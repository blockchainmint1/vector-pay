// Who the customer is, collected on VectorPay's checkout (wallets only send a
// private customer ID in account_ref). First visit: name, email, mailing address,
// confirmed with an emailed code. Later visits: just the emailed code.
import { createHash, randomInt } from "node:crypto";

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const VERIFY_WINDOW_MS = 30 * 60 * 1000;
const MAX_CODES_PER_HOUR = 5;

export type CustomerProfile = {
  fullName: string;
  email: string;
  addressLine1: string;
  addressLine2?: string | null | undefined;
  city: string;
  state: string;
  postalCode: string;
};

export type IdentityState = {
  required: boolean;
  verified: boolean;
  known: boolean;
  emailHint: string | null;
};

type Row = Record<string, unknown>;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const normEmail = (e: string) => e.trim().toLowerCase();
const hash = (orderId: string, code: string) => createHash("sha256").update(`${orderId}:${code}`).digest("hex");

function hint(email: string) {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}${"•".repeat(Math.max(2, user.length - 1))}@${domain}`;
}

export async function findCustomer(apiClientId: string | null, accountRef: string | null) {
  if (!apiClientId || !accountRef) return null;
  const db = await admin();
  const { data } = await db
    .from("wallet_customers")
    .select("*")
    .eq("api_client_id", apiClientId)
    .eq("account_ref", accountRef)
    .maybeSingle();
  return data;
}

/** Identity applies to wallet orders that carry a private customer ID. */
export async function identityState(row: Row): Promise<IdentityState> {
  const clientId = s(row["api_client_id"]);
  const ref = s(row["account_ref"]);
  if (!clientId || !ref) return { required: false, verified: true, known: false, emailHint: null };
  // Linked accounts are verified by their signed-in owner. A checkout email code
  // only counts for a short window, so a forwarded/leaked checkout link can't
  // reuse someone else's earlier confirmation.
  const verifiedAt = s(row["customer_verified_at"]);
  const fresh = verifiedAt ? Date.now() - new Date(verifiedAt).getTime() < VERIFY_WINDOW_MS : false;
  if (row["customer_user_id"] || fresh) {
    const email = s(row["merchant_email"]);
    return { required: true, verified: true, known: true, emailHint: email ? hint(email) : null };
  }
  const c = await findCustomer(clientId, ref);
  return { required: true, verified: false, known: !!c, emailHint: c ? hint(c.email) : null };
}

export async function assertIdentity(row: Row) {
  const st = await identityState(row);
  if (st.required && !st.verified) throw new Error("Please confirm your email before continuing.");
}

/** Sends a 6-digit code — to the email on file, or to a new customer's entered email. */
export async function startIdentity(row: Row, profile?: CustomerProfile) {
  const orderId = String(row["id"]);
  const st = await identityState(row);
  if (!st.required || st.verified) return { sent: false, emailHint: st.emailHint };

  const db = await admin();
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db
    .from("checkout_email_codes")
    .select("id", { count: "exact", head: true })
    .eq("transaction_id", orderId)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_CODES_PER_HOUR) throw new Error("Too many codes requested. Please wait a while and try again.");

  let email: string;
  let pending: CustomerProfile | null = null;
  if (st.known) {
    const c = await findCustomer(s(row["api_client_id"]), s(row["account_ref"]));
    email = c!.email;
  } else {
    if (!profile) throw new Error("Please fill in your details.");
    pending = { ...profile, email: normEmail(profile.email) };
    email = pending.email;
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db
    .from("checkout_email_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("transaction_id", orderId)
    .is("used_at", null);
  const { error } = await db.from("checkout_email_codes").insert({
    transaction_id: orderId,
    email,
    code_hash: hash(orderId, code),
    pending_profile: pending as never,
    expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
  });
  if (error) throw new Error(error.message);

  const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
  await sendTemplateEmail("checkout-code", email, {
    idempotencyKey: `checkout-code-${orderId}-${Date.now()}`,
    templateData: { code, name: pending?.fullName ?? undefined, reference: s(row["external_reference"]) ?? undefined },
  });
  return { sent: true, emailHint: hint(email) };
}

/** Checks the code; on success saves the profile (first time) and ties the order to it. */
export async function confirmIdentity(row: Row, code: string) {
  const orderId = String(row["id"]);
  const db = await admin();
  const { data: c } = await db
    .from("checkout_email_codes")
    .select("*")
    .eq("transaction_id", orderId)
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!c || new Date(c.expires_at).getTime() < Date.now()) throw new Error("That code expired. Request a new one.");
  if (c.attempts >= MAX_ATTEMPTS) throw new Error("Too many wrong tries. Request a new code.");
  if (c.code_hash !== hash(orderId, code.trim())) {
    await db.from("checkout_email_codes").update({ attempts: c.attempts + 1 }).eq("id", c.id);
    throw new Error("That code isn't right. Check the email and try again.");
  }
  await db.from("checkout_email_codes").update({ used_at: new Date().toISOString() }).eq("id", c.id);

  const clientId = s(row["api_client_id"])!;
  const ref = s(row["account_ref"])!;
  const now = new Date().toISOString();
  const p = c.pending_profile as CustomerProfile | null;
  if (p) {
    const { error } = await db.from("wallet_customers").upsert(
      {
        api_client_id: clientId,
        account_ref: ref,
        full_name: p.fullName,
        email: p.email,
        email_verified_at: now,
        address_line1: p.addressLine1,
        address_line2: p.addressLine2 ?? null,
        city: p.city,
        state: p.state,
        postal_code: p.postalCode,
      },
      { onConflict: "api_client_id,account_ref" },
    );
    if (error) throw new Error(error.message);
  }
  const cust = await findCustomer(clientId, ref);
  if (!cust) throw new Error("We couldn't save your details. Please try again.");

  const payload = (row["payload"] ?? {}) as Record<string, unknown>;
  await db
    .from("crypto_transactions")
    .update({
      customer_verified_at: now,
      wallet_customer_id: cust.id,
      merchant_name: cust.full_name,
      merchant_email: cust.email,
      payload: {
        ...payload,
        customer_address: {
          line1: cust.address_line1,
          line2: cust.address_line2,
          city: cust.city,
          state: cust.state,
          postal_code: cust.postal_code,
          country: cust.country,
        },
      } as never,
    })
    .eq("id", orderId);

  const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
  await emailOrderUpdate(orderId, String(row["status"]));
}
