/** Server-only ACH operations: reveal-on-demand and NACHA batch export. */

import { unseal } from "@/lib/plaid/plaid.server";
import {
  buildNachaFile,
  missingNachaSecrets,
  nachaConfigFromEnv,
  nextBankingDay,
  type NachaEntry,
} from "./nacha.server";

type SealedBank = {
  account: string;
  routing: string;
  holderNames?: string[];
  subtype?: string | null;
  amount?: number;
};

type BankSummary = {
  institution?: string;
  mask?: string;
  subtype?: string;
  routingLast4?: string;
  holderNames?: string[];
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ctx = { supabase: any; userId: string };

export type QueueOrder = {
  id: string;
  reference: string;
  customer: string;
  status: string;
  amount: number;
  asset: string;
  institution: string | null;
  mask: string | null;
  risk: string | null;
  authorizedAt: string | null;
};

export type AccessLogEntry = {
  id: string;
  action: string;
  reference: string | null;
  reason: string | null;
  fileName: string | null;
  created_at: string;
};

const FIELDS =
  "id, direction, status, status_history, merchant_name, merchant_email, asset, asset_amount, usd_amount, fee_usd, external_reference, bank_summary, sealed_bank, risk_decision, authorized_at, ach_batch_id, ach_exported_at, occurred_at, payload";

/** Cash-outs pay only the verified deposit minus fee; buys debit the order amount. */
function achAmount(row: any): number {
  if (row.direction !== "cashout") return Number(row.usd_amount);
  const v = Number((row.payload ?? {}).verified_payout_usd);
  if (!Number.isFinite(v) || v <= 0) throw new Error("This cash-out has no verified deposit yet — don't pay it until deposits are verified.");
  return v;
}

export async function requireAdmin(context: Ctx) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!data) throw new Error("Forbidden — administrator role required.");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as {
    from: (t: string) => any;
  };
}

async function logAccess(entry: {
  transaction_id?: string | null;
  reference?: string | null;
  action: string;
  actor_id: string;
  detail?: Record<string, unknown>;
}) {
  const db = await admin();
  await db.from("ach_access_log").insert({
    transaction_id: entry.transaction_id ?? null,
    reference: entry.reference ?? null,
    action: entry.action,
    actor_id: entry.actor_id,
    detail: entry.detail ?? {},
  });
}

/** Decrypts one order's bank details for manual processing; always audited. */
export async function revealBankDetails(id: string, reason: string, actorId: string) {
  const db = await admin();
  const { data: row, error } = await db.from("crypto_transactions").select(FIELDS).eq("id", id).single();
  if (error) throw new Error(error.message);
  if (!row.sealed_bank) throw new Error("This order has no verified bank account yet.");
  if (row.direction === "cashout" && !["paying", "paid", "completed"].includes(String(row.status))) {
    throw new Error("Bank details unlock only once this cash-out is approved for payout (status \"paying\").");
  }

  const bank = unseal<SealedBank>(row.sealed_bank as string);
  const summary = (row.bank_summary ?? {}) as BankSummary;

  await logAccess({
    transaction_id: row.id,
    reference: row.external_reference,
    action: "reveal_bank_details",
    actor_id: actorId,
    detail: { reason, mask: summary.mask ?? null, amount: row.direction === "cashout" ? Number((row.payload ?? {}).verified_payout_usd ?? 0) : Number(row.usd_amount) },
  });

  return {
    reference: row.external_reference as string | null,
    holderName: (bank.holderNames ?? summary.holderNames ?? []).join(", "),
    institution: summary.institution ?? null,
    accountType: bank.subtype ?? summary.subtype ?? null,
    accountNumber: bank.account,
    routingNumber: bank.routing,
    amount: row.direction === "cashout" ? Number((row.payload ?? {}).verified_payout_usd ?? 0) : Number(row.usd_amount),
    status: row.status as string,
  };
}

/** Authorized bank-debit orders that have not been exported into an ACH file. */
export async function exportQueue(): Promise<{
  configured: boolean;
  missingSecrets: string[];
  orders: QueueOrder[];
}> {
  const db = await admin();
  const { data, error } = await db
    .from("crypto_transactions")
    .select(FIELDS)
    .eq("direction", "topup")
    .not("sealed_bank", "is", null)
    .is("ach_batch_id", null)
    .order("authorized_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);

  const rows = (data ?? []).filter((r: any) =>
    ["debit_submitted", "verifying", "pending"].includes(String(r.status)),
  );

  return {
    configured: missingNachaSecrets().length === 0,
    missingSecrets: missingNachaSecrets(),
    orders: rows.map((r: any): QueueOrder => {
      const summary = (r.bank_summary ?? {}) as BankSummary;
      return {
        id: r.id as string,
        reference: (r.external_reference ?? "") as string,
        customer: r.merchant_name as string,
        status: r.status as string,
        amount: Number(r.usd_amount),
        asset: `${Number(r.asset_amount)} ${r.asset}`,
        institution: summary.institution ?? null,
        mask: summary.mask ?? null,
        risk: (r.risk_decision ?? null) as string | null,
        authorizedAt: (r.authorized_at ?? null) as string | null,
      };
    }),
  };
}

/** Builds a NACHA file for the selected orders and records the batch. */
export async function buildBatch(
  ids: string[],
  effectiveDays: number,
  markSubmitted: boolean,
  actorId: string,
) {
  const config = nachaConfigFromEnv();
  const db = await admin();

  const { data, error } = await db.from("crypto_transactions").select(FIELDS).in("id", ids);
  if (error) throw new Error(error.message);

  const rows = (data ?? []).filter((r: any) => r.sealed_bank && !r.ach_batch_id);
  if (rows.length === 0) throw new Error("None of the selected orders are ready for export.");

  const entries: NachaEntry[] = rows.map((r: any) => {
    const bank = unseal<SealedBank>(r.sealed_bank as string);
    const summary = (r.bank_summary ?? {}) as BankSummary;
    return {
      routing: bank.routing,
      account: bank.account,
      accountType: bank.subtype ?? summary.subtype ?? null,
      amount: achAmount(r),
      individualName: (bank.holderNames ?? summary.holderNames ?? [r.merchant_name])[0] ?? r.merchant_name,
      individualId: (r.external_reference ?? r.id) as string,
    };
  });

  const { data: seq } = await db.from("ach_batches").select("batch_number").order("batch_number", { ascending: false }).limit(1);
  const batchNumber = Number(seq?.[0]?.batch_number ?? 0) + 1;
  const effectiveDate = nextBankingDay(effectiveDays);

  const file = buildNachaFile({ entries, config, batchNumber, effectiveDate });
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const fileName = `vectorpay-ach-${String(batchNumber).padStart(4, "0")}-${stamp}.ach`;

  const { data: batch, error: batchError } = await db
    .from("ach_batches")
    .insert({
      file_name: fileName,
      batch_number: batchNumber,
      effective_date: file.effectiveDate,
      entry_count: file.entryCount,
      total_cents: file.totalCents,
      transaction_ids: rows.map((r: any) => r.id),
      created_by: actorId,
    })
    .select("id")
    .single();
  if (batchError) throw new Error(batchError.message);

  const at = new Date().toISOString();
  for (const r of rows) {
    const history = Array.isArray(r.status_history) ? r.status_history : [];
    await db
      .from("crypto_transactions")
      .update({
        ach_batch_id: batch.id,
        ach_exported_at: at,
        ...(markSubmitted ? { status: "debit_submitted" } : {}),
        status_history: [
          ...history,
          {
            status: markSubmitted ? "debit_submitted" : r.status,
            at,
            by: "console",
            note: `Included in ACH batch ${batchNumber} (${fileName})`,
          },
        ],
      })
      .eq("id", r.id);
  }

  await logAccess({
    action: "export_nacha_batch",
    actor_id: actorId,
    detail: {
      batch_number: batchNumber,
      file_name: fileName,
      entry_count: file.entryCount,
      total_cents: file.totalCents,
      effective_date: file.effectiveDate,
      transaction_ids: rows.map((r: any) => r.id),
    },
  });

  return {
    fileName,
    content: file.content,
    entryCount: file.entryCount,
    totalUsd: file.totalCents / 100,
    effectiveDate: file.effectiveDate,
    batchNumber,
  };
}

export async function accessLog(): Promise<AccessLogEntry[]> {
  const db = await admin();
  const { data, error } = await db
    .from("ach_access_log")
    .select("id, action, reference, detail, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: any): AccessLogEntry => {
    const detail = (r.detail ?? {}) as Record<string, unknown>;
    return {
      id: String(r.id),
      action: String(r.action),
      reference: r.reference ? String(r.reference) : null,
      reason: typeof detail["reason"] === "string" ? detail["reason"] : null,
      fileName: typeof detail["file_name"] === "string" ? detail["file_name"] : null,
      created_at: String(r.created_at),
    };
  });
}
