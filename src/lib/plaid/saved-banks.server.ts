// Payout banks remembered per wallet customer (api_client_id + account_ref).
// account_ref arrives inside an HMAC-signed wallet order, so only the wallet
// can say which customer an order belongs to. A saved bank can only ever pay
// the customer it was verified for — the checkout page never shows full numbers.

export interface SavedBankView {
  institution: string | null;
  mask: string;
  subtype: string | null;
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const normEmail = (e: string | null | undefined) => (e ?? "").trim().toLowerCase() || null;

/**
 * A saved bank is reused only when BOTH the wallet's customer ID and the
 * order's email match what was on file when the bank was verified.
 */
export async function findSavedBank(
  apiClientId: string | null,
  accountRef: string | null,
  email: string | null,
) {
  if (!apiClientId || !accountRef) return null;
  // Linked VectorPay account: its default bank is the payout bank.
  {
    const { findLinkedCustomer, defaultBankFor } = await import("@/lib/account/links.server");
    const linked = await findLinkedCustomer(apiClientId, accountRef);
    if (linked) {
      const b = await defaultBankFor(linked.userId);
      return b ? { ...b, customer_email: linked.profile?.email ?? null } : null;
    }
  }
  const db = await admin();
  let wanted = normEmail(email);
  if (!wanted) {
    // Wallets no longer send an email — use the customer's confirmed email on file.
    const { data: c } = await db
      .from("wallet_customers")
      .select("email, email_verified_at")
      .eq("api_client_id", apiClientId)
      .eq("account_ref", accountRef)
      .maybeSingle();
    wanted = c?.email_verified_at ? normEmail(c.email) : null;
  }
  if (!wanted) return null;
  const { data } = await db
    .from("saved_payout_banks")
    .select("id, institution, mask, subtype, routing_last4, holder_names, sealed_bank, customer_email")
    .eq("api_client_id", apiClientId)
    .eq("account_ref", accountRef)
    .is("revoked_at", null)
    .maybeSingle();
  if (!data || normEmail(data.customer_email) !== wanted) return null;
  return data;
}

export function viewOf(row: { institution: string | null; mask: string; subtype: string | null } | null): SavedBankView | null {
  return row ? { institution: row.institution, mask: row.mask, subtype: row.subtype } : null;
}

export async function saveBank(input: {
  apiClientId: string;
  accountRef: string;
  institution: string | null;
  mask: string;
  subtype: string;
  routingLast4: string;
  holderNames: string[];
  sealedBank: string;
  email: string | null;
}) {
  const db = await admin();
  await db.from("saved_payout_banks").upsert(
    {
      api_client_id: input.apiClientId,
      account_ref: input.accountRef,
      institution: input.institution,
      mask: input.mask,
      subtype: input.subtype,
      routing_last4: input.routingLast4,
      holder_names: input.holderNames,
      sealed_bank: input.sealedBank,
      customer_email: normEmail(input.email),
      last_used_at: new Date().toISOString(),
      revoked_at: null,
    },
    { onConflict: "api_client_id,account_ref" },
  );
}

export async function touchSavedBank(id: string) {
  const db = await admin();
  const at = new Date().toISOString();
  await db.from("saved_payout_banks").update({ last_used_at: at }).eq("id", id);
  await db.from("customer_banks").update({ last_used_at: at }).eq("id", id);
}
