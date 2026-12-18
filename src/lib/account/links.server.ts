// Customer accounts <-> wallet links. A customer signs up on VectorPay, links a
// bank, then shows a one-time code that their wallet redeems in a signed call
// carrying its private customer ID (account_ref). From then on every order from
// that wallet ID belongs to this account — no checkout identity step.
import { createHash, randomInt } from "node:crypto";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
const hashCode = (c: string) => createHash("sha256").update(`wallet-link:${normCode(c)}`).digest("hex");

export async function createLinkCode(userId: string) {
  const db = await admin();
  // One live code per user.
  await db.from("wallet_link_codes").update({ used_at: new Date().toISOString() }).eq("user_id", userId).is("used_at", null);
  const code = Array.from({ length: 8 }, () => ALPHABET[randomInt(0, ALPHABET.length)]).join("");
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
  const { data, error } = await db
    .from("wallet_link_codes")
    .insert({ user_id: userId, code_hash: hashCode(code), expires_at: expiresAt })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: data.id, code, expiresAt };
}

export async function linkCodeStatus(userId: string, id: string) {
  const db = await admin();
  const { data } = await db.from("wallet_link_codes").select("used_at, link_id, expires_at").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!data) return { state: "missing" as const };
  if (data.link_id) return { state: "linked" as const };
  if (data.used_at || new Date(data.expires_at).getTime() < Date.now()) return { state: "expired" as const };
  return { state: "waiting" as const };
}

export type DefaultBank = {
  id: string;
  institution: string | null;
  mask: string;
  subtype: string | null;
  routing_last4: string | null;
  holder_names: string[];
  sealed_bank: string;
};

export async function defaultBankFor(userId: string): Promise<DefaultBank | null> {
  const db = await admin();
  const { data } = await db
    .from("customer_banks")
    .select("id, institution, mask, subtype, routing_last4, holder_names, sealed_bank, is_default, created_at")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as DefaultBank | null) ?? null;
}

/** The VectorPay account a wallet customer ID is linked to, if any. */
export async function findLinkedCustomer(apiClientId: string | null, accountRef: string | null) {
  if (!apiClientId || !accountRef) return null;
  const db = await admin();
  const { data: link } = await db
    .from("wallet_links")
    .select("id, user_id, setup_wallet")
    .eq("api_client_id", apiClientId)
    .eq("account_ref", accountRef)
    .is("revoked_at", null)
    .maybeSingle();
  if (!link) return null;
  const { data: profile } = await db.from("customer_profiles").select("*").eq("user_id", link.user_id).maybeSingle();
  return { linkId: link.id, userId: link.user_id, setupWallet: link.setup_wallet, profile };
}

/** Wallet redeems a code shown on the customer's dashboard. */
export async function redeemLinkCode(apiClientId: string, accountRef: string, code: string) {
  const db = await admin();
  const { data: row } = await db.from("wallet_link_codes").select("*").eq("code_hash", hashCode(code)).maybeSingle();
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    return { ok: false as const, error: "invalid_or_expired_code" };
  }
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false as const, error: "too_many_attempts" };

  const existing = await findLinkedCustomer(apiClientId, accountRef);
  if (existing && existing.userId !== row.user_id) {
    await db.from("wallet_link_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
    return { ok: false as const, error: "wallet_linked_to_another_account" };
  }
  let linkId = existing?.linkId ?? null;
  if (!linkId) {
    const { data: link, error } = await db
      .from("wallet_links")
      .insert({ user_id: row.user_id, api_client_id: apiClientId, account_ref: accountRef })
      .select("id")
      .single();
    if (error) return { ok: false as const, error: "link_failed" };
    linkId = link.id;
    // Security notice to the account owner, once per new link. Never blocks the link.
    const { notifyWalletLinked } = await import("./link-notice.server");
    await notifyWalletLinked(link.id);
  }
  await db.from("wallet_link_codes").update({ used_at: new Date().toISOString(), link_id: linkId }).eq("id", row.id);
  // Earlier orders from this wallet ID now show on the customer's dashboard.
  await db
    .from("crypto_transactions")
    .update({ customer_user_id: row.user_id })
    .eq("api_client_id", apiClientId)
    .eq("account_ref", accountRef)
    .is("customer_user_id", null);
  return { ok: true as const, userId: row.user_id };
}

export async function linkReply(apiClientId: string, accountRef: string) {
  const linked = await findLinkedCustomer(apiClientId, accountRef);
  if (!linked) return { linked: false, customer: null, payout_bank: null, setup_wallet: null };
  const bank = await defaultBankFor(linked.userId);
  return {
    linked: true,
    customer: { first_name: (linked.profile?.full_name ?? "").split(" ")[0] || null },
    payout_bank: bank ? { institution: bank.institution, mask: bank.mask, subtype: bank.subtype } : null,
    // The wallet address whose own in-wallet setup made this link; null for links made with a code.
    setup_wallet: linked.setupWallet ?? null,
  };
}

/** Signed wallet endpoint: { code, account_ref } links; { account_ref } alone reports status. */
export function createWalletLinkHandler(secretEnvNames?: string[]) {
  return async ({ request }: { request: Request }) => {
    const rawBody = await request.text();
    const { authenticateSignedPartner } = await import("@/lib/partner-api.server");
    const client = await authenticateSignedPartner(request, rawBody, secretEnvNames);
    const json = (b: unknown, status = 200) =>
      new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (!client) return json({ error: "unauthorized" }, 401);
    let body: { code?: unknown; account_ref?: unknown; user_id?: unknown };
    try {
      body = JSON.parse(rawBody || "{}");
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    const accountRef = typeof body.account_ref === "string" ? body.account_ref.trim() : typeof body.user_id === "string" ? body.user_id.trim() : "";
    if (!accountRef || accountRef.length > 200) return json({ error: "missing_account_ref" }, 400);
    if (typeof body.code === "string" && body.code.trim()) {
      const r = await redeemLinkCode(client.id, accountRef, body.code);
      if (!r.ok) return json({ linked: false, error: r.error }, r.error === "wallet_linked_to_another_account" ? 409 : 400);
    }
    return json(await linkReply(client.id, accountRef));
  };
}
