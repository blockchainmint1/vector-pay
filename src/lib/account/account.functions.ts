// Customer account server functions (signed-in customer only).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  addressLine1: z.string().trim().min(3).max(200),
  addressLine2: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(50),
  postalCode: z.string().trim().min(3).max(20),
});

export const getMyAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const a = await db();
    const email = (context.claims as { email?: string }).email ?? null;
    const [{ data: profile }, { data: banks }, { data: links }] = await Promise.all([
      a.from("customer_profiles").select("*").eq("user_id", context.userId).maybeSingle(),
      a
        .from("customer_banks")
        .select("id, institution, mask, subtype, routing_last4, is_default, created_at, last_used_at")
        .eq("user_id", context.userId)
        .is("revoked_at", null)
        .order("created_at", { ascending: false }),
      a
        .from("wallet_links")
        .select("id, linked_at, account_ref, api_clients(name)")
        .eq("user_id", context.userId)
        .is("revoked_at", null)
        .order("linked_at", { ascending: false }),
    ]);
    return {
      email,
      profile,
      banks: banks ?? [],
      wallets: (links ?? []).map((l) => ({
        id: l.id,
        linkedAt: l.linked_at,
        wallet: (l.api_clients as { name?: string } | null)?.name ?? "Wallet",
        refHint: `…${l.account_ref.slice(-6)}`,
      })),
    };
  });

export const saveMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => profileSchema.parse(d))
  .handler(async ({ data, context }) => {
    const email = (context.claims as { email?: string }).email;
    if (!email) throw new Error("Your sign-in has no email address.");
    const { error } = await context.supabase.from("customer_profiles").upsert(
      {
        user_id: context.userId,
        email: email.toLowerCase(),
        full_name: data.fullName,
        address_line1: data.addressLine1,
        address_line2: data.addressLine2 || null,
        city: data.city,
        state: data.state.toUpperCase(),
        postal_code: data.postalCode,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const startMyBankLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ redirectUri: z.string().url().max(500).optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { createLinkToken } = await import("@/lib/plaid/plaid.server");
    const email = (context.claims as { email?: string }).email ?? null;
    const r = await createLinkToken(`vpu_${context.userId}`, data.redirectUri, { email });
    return { linkToken: r.link_token };
  });

export const addMyBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ publicToken: z.string().trim().min(10).max(400), accountId: z.string().trim().max(128).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { verifyBank } = await import("@/lib/plaid/checkout.server");
    const b = await verifyBank(data.publicToken, data.accountId);
    const a = await db();
    const { count } = await a
      .from("customer_banks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .is("revoked_at", null);
    const first = (count ?? 0) === 0;
    const { error } = await a.from("customer_banks").insert({
      user_id: context.userId,
      institution: b.institution,
      mask: b.mask,
      subtype: b.subtype,
      routing_last4: b.routingLast4,
      holder_names: b.holderNames,
      sealed_bank: b.sealedRef,
      is_default: first,
    });
    if (error) throw new Error(error.message);
    return { institution: b.institution, mask: b.mask };
  });

const idSchema = z.object({ id: z.string().uuid() });

export const setDefaultBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const a = await db();
    const { data: own } = await a.from("customer_banks").select("id").eq("id", data.id).eq("user_id", context.userId).is("revoked_at", null).maybeSingle();
    if (!own) throw new Error("Bank not found.");
    await a.from("customer_banks").update({ is_default: false }).eq("user_id", context.userId);
    await a.from("customer_banks").update({ is_default: true }).eq("id", data.id);
    return { ok: true };
  });

export const removeBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const a = await db();
    const { data: row } = await a.from("customer_banks").select("id, is_default").eq("id", data.id).eq("user_id", context.userId).maybeSingle();
    if (!row) throw new Error("Bank not found.");
    await a.from("customer_banks").update({ revoked_at: new Date().toISOString(), is_default: false }).eq("id", data.id);
    if (row.is_default) {
      const { data: next } = await a.from("customer_banks").select("id").eq("user_id", context.userId).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (next) await a.from("customer_banks").update({ is_default: true }).eq("id", next.id);
    }
    return { ok: true };
  });

export const createWalletLinkCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { createLinkCode } = await import("./links.server");
    return createLinkCode(context.userId);
  });

export const getWalletLinkCodeStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { linkCodeStatus } = await import("./links.server");
    return linkCodeStatus(context.userId, data.id);
  });

export const unlinkWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const a = await db();
    await a.from("wallet_links").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).eq("user_id", context.userId);
    return { ok: true };
  });

export const listMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const a = await db();
    const { data } = await a
      .from("crypto_transactions")
      .select("id, direction, status, asset, chain, asset_amount, usd_amount, fee_usd, external_reference, onchain_txid, bank_summary, source, occurred_at, status_history")
      .eq("customer_user_id", context.userId)
      .order("occurred_at", { ascending: false })
      .limit(200);
    const ids = (data ?? []).map((o) => o.id);
    const { data: tr } = ids.length
      ? await a
          .from("cashout_transfers")
          .select("transaction_id, chain, asset, from_address, txid, claimed_amount, claimed_usd, credited_amount, status, created_at")
          .in("transaction_id", ids)
          .order("created_at", { ascending: true })
      : { data: [] };
    return (data ?? []).map((o) => {
      const bank = (o.bank_summary ?? null) as { institution?: string | null; mask?: string } | null;
      return {
        id: o.id,
        side: o.direction === "topup" ? ("buy" as const) : ("sell" as const),
        status: o.status as string,
        asset: o.asset,
        chain: o.chain,
        assetAmount: Number(o.asset_amount),
        usdAmount: Number(o.usd_amount),
        feeUsd: Number(o.fee_usd),
        reference: o.external_reference,
        txid: o.onchain_txid,
        bank: bank?.mask ? { institution: bank.institution ?? null, mask: bank.mask } : null,
        wallet: o.source,
        at: o.occurred_at,
        history: (Array.isArray(o.status_history) ? o.status_history : []) as { status: string; at: string }[],
        transfers: (tr ?? [])
          .filter((t) => t.transaction_id === o.id)
          .map((t) => ({
            chain: t.chain,
            asset: t.asset,
            from: t.from_address,
            txid: t.txid,
            amount: t.claimed_amount == null ? null : Number(t.claimed_amount),
            usd: t.claimed_usd == null ? null : Number(t.claimed_usd),
            credited: Number(t.credited_amount),
            status: t.status,
          })),
      };
    });
  });

/* ─── admin ─── */
export const listCustomersAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Forbidden");
    const a = await db();
    const [{ data: profiles }, { data: banks }, { data: links }, { data: orders }] = await Promise.all([
      a.from("customer_profiles").select("*").order("created_at", { ascending: false }),
      a.from("customer_banks").select("user_id, institution, mask, subtype, is_default").is("revoked_at", null),
      a.from("wallet_links").select("user_id, linked_at, account_ref, api_clients(name)").is("revoked_at", null),
      a
        .from("crypto_transactions")
        .select("id, customer_user_id, direction, status, asset, usd_amount, external_reference, occurred_at")
        .not("customer_user_id", "is", null)
        .order("occurred_at", { ascending: false })
        .limit(1000),
    ]);
    return (profiles ?? []).map((p) => ({
      userId: p.user_id,
      name: p.full_name,
      email: p.email,
      address: [p.address_line1, p.address_line2, `${p.city}, ${p.state} ${p.postal_code}`].filter(Boolean).join(", "),
      createdAt: p.created_at,
      banks: (banks ?? []).filter((b) => b.user_id === p.user_id),
      wallets: (links ?? [])
        .filter((l) => l.user_id === p.user_id)
        .map((l) => ({ wallet: (l.api_clients as { name?: string } | null)?.name ?? "Wallet", ref: l.account_ref, linkedAt: l.linked_at })),
      orders: (orders ?? []).filter((o) => o.customer_user_id === p.user_id),
    }));
  });
