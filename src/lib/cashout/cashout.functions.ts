import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const idSchema = z.object({ id: z.string().uuid() });

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
}

export const listCashoutTransfers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("cashout_transfers")
      .select("id, chain, asset, from_address, to_address, txid, claimed_usd, claimed_amount, checks, credited_amount, status, verified_at")
      .eq("transaction_id", data.id)
      .order("created_at");
    if (error) throw new Error(error.message);
    return { rows: JSON.parse(JSON.stringify(rows ?? [])) as Array<Record<string, string | number | null | Array<Record<string, string>>>> };
  });

export const recheckCashoutDeposits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { verifyCashoutOrder } = await import("./verify.server");
    return verifyCashoutOrder(data.id);
  });

/** Ops approves a TSD sweep that held for review (payout over the threshold). */
export const approveSweepReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: o } = await supabaseAdmin
      .from("crypto_transactions")
      .select("id, status, source, payload, status_history")
      .eq("id", data.id)
      .single();
    if (!o || o.source !== "vectorpay_sweep") throw new Error("Not a sweep order.");
    if ((o.status as string) !== "review") throw new Error("This order isn't waiting for review.");
    const payload = { ...((o.payload ?? {}) as Record<string, unknown>), review_approved: true, review_approved_by: context.userId, review_approved_at: new Date().toISOString() };
    const history = [
      ...(Array.isArray(o.status_history) ? (o.status_history as unknown[]) : []),
      { status: "review", at: new Date().toISOString(), by: "console", by_user: context.userId, note: "Ops approved the payout" },
    ];
    const { error } = await supabaseAdmin
      .from("crypto_transactions")
      .update({ payload: payload as never, status_history: history as never })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    const { verifyCashoutOrder } = await import("./verify.server");
    return verifyCashoutOrder(data.id);
  });

/** Ops retries attaching the customer's account bank after a sweep broadcast
 *  succeeded but the automatic bank attach failed (bank_attach_failed). */
export const attachSweepBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: o } = await supabaseAdmin
      .from("crypto_transactions")
      .select("id, source, external_reference, customer_user_id, payload")
      .eq("id", data.id)
      .single();
    if (!o || o.source !== "vectorpay_sweep" || !o.external_reference || !o.customer_user_id)
      throw new Error("Not a sweep order with a customer account.");
    const { attachAccountBank } = await import("@/lib/plaid/checkout.server");
    await attachAccountBank(o.external_reference, o.customer_user_id);
    const payload = { ...((o.payload ?? {}) as Record<string, unknown>) };
    delete payload["bank_attach_failed"];
    await supabaseAdmin.from("crypto_transactions").update({ payload: payload as never }).eq("id", data.id);
    return { ok: true as const };
  });

/** Public deposit addresses only — paste these into Beekeeper's CASHOUT_DEPOSIT_ADDRESSES. */
export const getDepositAddresses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const m = await import("./deposit-addresses.server");
    const withSource = await m.depositAddressesWithSource();
    const { data: vault } = await context.supabase.from("treasury_xpubs").select("chain, path, fingerprint, address, updated_at");
    return {
      addresses: Object.fromEntries(Object.entries(withSource).map(([k, v]) => [k, v.address])),
      sources: Object.fromEntries(Object.entries(withSource).map(([k, v]) => [k, v.source])),
      vault: vault ?? [],
      seedConfigured: m.seedConfigured(),
    };
  });

const pairingSchema = z.object({ pairing: z.string().min(10).max(20000), confirmReplace: z.boolean().default(false) });

/** Check an HME Vault pairing and show which addresses it would produce. Saves nothing. */
export const previewVaultPairing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pairingSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const m = await import("./deposit-addresses.server");
    const parsed = m.parsePairing(data.pairing);
    const current = await m.allDepositAddresses();
    const next = m.chainAddresses(Object.fromEntries(parsed.keys.map((k) => [k.chain, k.address])));
    const changes = Object.entries(next).map(([chain, address]) => ({
      chain,
      address,
      current: current[chain] ?? null,
      changed: !!current[chain] && current[chain]!.toLowerCase() !== address.toLowerCase(),
    }));
    return { fingerprint: parsed.fingerprint, changes };
  });

/** Store the vault's public xpubs; addresses then come from them instead of the SEED secret. */
export const saveVaultPairing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => pairingSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const m = await import("./deposit-addresses.server");
    const parsed = m.parsePairing(data.pairing);
    const current = await m.allDepositAddresses();
    const next = m.chainAddresses(Object.fromEntries(parsed.keys.map((k) => [k.chain, k.address])));
    const changed = Object.entries(next).filter(([c, a]) => current[c] && current[c]!.toLowerCase() !== a.toLowerCase());
    if (changed.length && !data.confirmReplace)
      throw new Error("These keys produce different receiving addresses than the ones in use. Confirm the replacement first.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from("treasury_xpubs").upsert(
      parsed.keys.map((k) => ({ chain: k.chain, xpub: k.xpub, path: k.path, address: k.address, fingerprint: parsed.fingerprint, added_by: context.userId, updated_at: now })),
    );
    if (error) throw new Error(error.message);
    return { saved: parsed.keys.length, replaced: changed.map(([c]) => c) };
  });

/** Live treasury balances reconciled against credited deposits. */
export const getTreasuryReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { treasuryReport } = await import("./treasury.server");
    return JSON.parse(JSON.stringify(await treasuryReport(supabaseAdmin))) as Awaited<ReturnType<typeof treasuryReport>>;
  });
