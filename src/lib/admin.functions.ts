import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const createSchema = z.object({
  direction: z.enum(["topup", "cashout"]),
  status: z.enum(["pending", "verifying", "debit_submitted", "settled", "returned", "awaiting_deposit", "confirming", "paying", "paid", "completed", "failed", "cancelled", "review"]).default("completed"),
  merchantName: z.string().trim().min(1).max(200),
  merchantEmail: z.string().trim().email().max(200).or(z.literal("")).optional().default(""),
  asset: z.string().trim().min(1).max(20).default("USDT"),
  assetAmount: z.number().nonnegative().max(1_000_000_000),
  usdAmount: z.number().nonnegative().max(1_000_000_000),
  rate: z.number().nonnegative().max(1_000_000_000).optional(),
  feeUsd: z.number().nonnegative().max(1_000_000).default(0),
  externalReference: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  occurredAt: z.string().trim().min(1).max(40).optional(),
});

const updateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "verifying", "debit_submitted", "settled", "returned", "awaiting_deposit", "confirming", "paying", "paid", "completed", "failed", "cancelled", "review"]),
});

const fulfillSchema = z.object({
  id: z.string().uuid(),
  txid: z.string().trim().min(4).max(200),
  status: z
    .enum(["pending", "verifying", "debit_submitted", "settled", "returned", "awaiting_deposit", "confirming", "paying", "paid", "completed", "failed", "cancelled", "review"])
    .optional(),
  notes: z.string().trim().max(2000).optional(),
});

const deleteSchema = z.object({ id: z.string().uuid() });


const listSchema = z
  .object({
    direction: z.enum(["topup", "cashout"]).optional(),
    limit: z.number().int().min(1).max(200).default(100),
  })
  .default({ limit: 100 });

export const getAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    return { isAdmin: Boolean(data), userId: context.userId };
  });

export const listCryptoTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => listSchema.parse(data ?? { limit: 100 }))
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("crypto_transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(data.limit);

    if (data.direction) query = query.eq("direction", data.direction);

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const createCryptoTransaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => createSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("crypto_transactions")
      .insert({
        direction: data.direction,
        status: data.status,
        merchant_name: data.merchantName,
        merchant_email: data.merchantEmail || null,
        asset: data.asset.toUpperCase(),
        asset_amount: data.assetAmount,
        usd_amount: data.usdAmount,
        rate: data.rate ?? null,
        fee_usd: data.feeUsd,
        external_reference: data.externalReference || null,
        notes: data.notes || null,
        source: "manual",
        occurred_at: data.occurredAt ? new Date(data.occurredAt).toISOString() : new Date().toISOString(),
        created_by: context.userId,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return row;
  });

export const updateCryptoTransactionStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => updateSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: current, error: readError } = await context.supabase
      .from("crypto_transactions")
      .select("id, status, status_history, api_client_id, external_reference, account_ref, source")
      .eq("id", data.id)
      .single();
    if (readError) throw new Error(readError.message);

    const history = Array.isArray(current.status_history) ? current.status_history : [];
    const at = new Date().toISOString();

    const { error } = await context.supabase
      .from("crypto_transactions")
      .update({
        status: data.status,
        status_history: [...history, { status: data.status, at, by: "console" }],
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);

    if (current.status !== data.status) {
      const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
      await emailOrderUpdate(data.id, data.status);
    }
    if (current.source === "beekeeper" && current.external_reference && current.status !== data.status) {
      const { notifyBeekeeperStatus } = await import("@/lib/cashout/verify.server");
      await notifyBeekeeperStatus({ reference: current.external_reference, status: data.status, detail: "Updated by VectorPay operations" });
    }

    if (current.api_client_id && current.status !== data.status) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { notifyPartner } = await import("@/lib/partner-api.server");
      const { data: client } = await supabaseAdmin
        .from("api_clients")
        .select("callback_url, callback_secret, active")
        .eq("id", current.api_client_id)
        .maybeSingle();
      if (client?.active) {
        await notifyPartner(client, {
          event: "order.status_changed",
          order_id: current.id,
          reference: current.external_reference,
          account_ref: current.account_ref,
          status: data.status,
          previous_status: current.status,
          occurred_at: at,
        });
      }
    }

    return { ok: true as const };
  });

/** Ops records the on-chain send (txid) and optionally advances the order. */
export const fulfillCryptoTransaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => fulfillSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: current, error: readError } = await context.supabase
      .from("crypto_transactions")
      .select("id, status, status_history, api_client_id, external_reference, account_ref, notes, source")
      .eq("id", data.id)
      .single();
    if (readError) throw new Error(readError.message);

    const history = Array.isArray(current.status_history) ? current.status_history : [];
    const at = new Date().toISOString();
    const nextStatus = data.status ?? current.status;

    const { error } = await context.supabase
      .from("crypto_transactions")
      .update({
        onchain_txid: data.txid,
        status: nextStatus,
        status_history: [
          ...history,
          { status: nextStatus, at, by: "console", note: `On-chain send recorded: ${data.txid}` },
        ],
        ...(data.notes ? { notes: data.notes } : {}),
      })
      .eq("id", data.id);

    if (error) throw new Error(error.message);

    {
      const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
      await emailOrderUpdate(data.id, nextStatus);
    }
    if (current.source === "beekeeper" && current.external_reference) {
      const { notifyBeekeeperStatus } = await import("@/lib/cashout/verify.server");
      await notifyBeekeeperStatus({ reference: current.external_reference, status: nextStatus, detail: `Payout sent: ${data.txid}` });
    }

    if (current.api_client_id) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { notifyPartner } = await import("@/lib/partner-api.server");
      const { data: client } = await supabaseAdmin
        .from("api_clients")
        .select("callback_url, callback_secret, active")
        .eq("id", current.api_client_id)
        .maybeSingle();
      if (client?.active) {
        await notifyPartner(client, {
          event: "order.fulfilled",
          order_id: current.id,
          reference: current.external_reference,
          account_ref: current.account_ref,
          status: nextStatus,
          previous_status: current.status,
          onchain_txid: data.txid,
          occurred_at: at,
        });
      }
    }

    return { ok: true as const };
  });


export const deleteCryptoTransaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => deleteSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("crypto_transactions")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
