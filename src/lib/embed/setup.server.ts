// Bank setup shown inside a wallet (BeeKeeper frames /embed/setup).
//
// The wallet's server starts a session in a signed call; the person then gives
// their details, confirms an emailed code and connects a bank on VectorPay's
// own page. No cookies or sign-in: the one-time session token travels in the
// URL and request bodies, and the bank step additionally needs a proof that is
// handed only to the browser that confirmed the emailed code.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { defaultBankFor, findLinkedCustomer } from "@/lib/account/links.server";
import type { CustomerProfile } from "@/lib/plaid/customer.server";
import {
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
  MAX_CODE_ATTEMPTS_PER_EMAIL,
  MAX_CODES_PER_EMAIL_PER_HOUR,
  MAX_CODES_PER_SESSION,
  MAX_SETUP_SESSIONS_PER_DAY,
  SESSION_TTL_MS,
  cleanAccountRef,
  cleanWalletAddress,
  nextStep,
  proofCountsFor,
  setupUrl,
  type SetupStep,
} from "./setup-rules";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const tokenHash = (t: string) => sha(`embed-setup:${t}`);
const proofHash = (id: string, p: string) => sha(`embed-proof:${id}:${p}`);
const codeHash = (id: string, c: string) => sha(`embed-code:${id}:${c}`);
const normEmail = (e: string) => e.trim().toLowerCase();
// The cross-session event log stores only this fingerprint, never the email.
const emailHash = (e: string) => sha(`embed-email:${normEmail(e)}`);

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function hint(email: string) {
  const [user = "", domain = ""] = email.split("@");
  return `${user.slice(0, 1)}${"•".repeat(Math.max(2, user.length - 1))}@${domain}`;
}

export type SetupState = {
  step: SetupStep;
  /** The wallet ID already belongs to an account: only the emailed code is asked. */
  known: boolean;
  emailHint: string | null;
  /** Shown only to the browser that confirmed the code. */
  bank: { institution: string | null; mask: string } | null;
};

const EXPIRED: SetupState = { step: "expired", known: false, emailHint: null, bank: null };

/* ─── wallet server → start a session ──────────────────────────────── */

class SetupSessionDailyLimitError extends Error {}

export async function createSetupSession(apiClientId: string, accountRef: string, walletAddress: string) {
  const db = await admin();
  const linked = await findLinkedCustomer(apiClientId, accountRef);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  // One transaction counts recent starts, revokes earlier unfinished windows,
  // and inserts the new one. A fresh link cannot reset the daily allowance.
  const { data: gate, error } = await db.rpc("embed_setup_create_session", {
    _token_hash: tokenHash(token),
    _api_client_id: apiClientId,
    _account_ref: accountRef,
    _wallet_address: walletAddress,
    // SQL accepts NULL for a not-yet-linked customer; generated RPC argument
    // types do not express nullable parameters.
    _user_id: (linked?.userId ?? null) as never,
    _expires_at: expiresAt,
    _max_daily: MAX_SETUP_SESSIONS_PER_DAY,
  });
  if (error) {
    console.error("embed setup session gate failed", error.message);
    throw new Error("Couldn't start bank setup. Please try again.");
  }
  if (gate === "daily_limit") throw new SetupSessionDailyLimitError();
  if (gate !== "ok") throw new Error("Couldn't start bank setup. Please try again.");
  return { setup_url: setupUrl(token), expires_at: expiresAt };
}

/** Signed wallet endpoint: POST { account_ref, wallet_address } → { setup_url, expires_at }. */
export function createWalletSetupHandler(secretEnvNames?: string[]) {
  return async ({ request }: { request: Request }) => {
    const json = (b: unknown, status = 200) =>
      new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const rawBody = await request.text();
    const { authenticateSignedPartner } = await import("@/lib/partner-api.server");
    const client = await authenticateSignedPartner(request, rawBody, secretEnvNames);
    if (!client) return json({ error: "unauthorized" }, 401);
    let body: { account_ref?: unknown; wallet_address?: unknown };
    try {
      body = JSON.parse(rawBody || "{}");
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
    const accountRef = cleanAccountRef(body.account_ref);
    if (!accountRef) return json({ error: "missing_account_ref" }, 400);
    const wallet = cleanWalletAddress(body.wallet_address);
    if (!wallet) return json({ error: "invalid_wallet_address" }, 400);
    // parent_origin is ignored on purpose: who may frame the form is fixed in our own code.
    try {
      return json(await createSetupSession(client.id, accountRef, wallet));
    } catch (e) {
      if (e instanceof SetupSessionDailyLimitError) {
        return json({ error: "daily_limit", message: "Too many setup windows were started for this wallet customer. Please try again later." }, 429);
      }
      console.error("embed setup session failed", e);
      return json({ error: "setup_unavailable" }, 500);
    }
  };
}

/* ─── the form ─────────────────────────────────────────────────────── */

async function loadSession(token: string) {
  if (!token || token.length < 20 || token.length > 200) return null;
  const db = await admin();
  const { data } = await db.from("embed_setup_sessions").select("*").eq("token_hash", tokenHash(token)).maybeSingle();
  if (!data || data.revoked_at) return null;
  if (new Date(data.expires_at).getTime() < Date.now()) return null;
  return data;
}
type Session = NonNullable<Awaited<ReturnType<typeof loadSession>>>;

/** Google address lookups allowed per setup window: typing lookups and address picks. */
export const ADDRESS_LOOKUP_LIMITS = { suggest: 40, details: 5 } as const;

/**
 * Only a live, unfinished, unlinked wallet setup may spend address-lookup requests,
 * and each one is counted in the database before Google is called, so parallel
 * requests cannot pass the per-window limit.
 */
export async function requireAddressSetupSession(token: string, kind: keyof typeof ADDRESS_LOOKUP_LIMITS) {
  const s = await loadSession(token);
  if (!s || s.completed_at || s.verified_at) throw new Error("Address lookup is unavailable for this setup.");
  const linked = await findLinkedCustomer(s.api_client_id, s.account_ref);
  if (linked) throw new Error("Address lookup is unavailable for this setup.");
  const db = await admin();
  const { data: allowed, error } = await db.rpc("embed_setup_address_lookup", {
    _session_id: s.id, _kind: kind, _max: ADDRESS_LOOKUP_LIMITS[kind],
  });
  // A failed count refuses the lookup: the form falls back to manual entry.
  if (error || allowed !== true) throw new Error("Address lookup is unavailable for this setup.");
}

function proofOk(s: Session, proof: string | undefined) {
  return !!proof && !!s.proof_hash && !!s.verified_at && !!s.user_id && same(s.proof_hash, proofHash(s.id, proof));
}

async function accountEmail(userId: string): Promise<string | null> {
  const db = await admin();
  const { data: p } = await db.from("customer_profiles").select("email").eq("user_id", userId).maybeSingle();
  if (p?.email) return normEmail(p.email);
  const { data } = await db.auth.admin.getUserById(userId);
  return data?.user?.email ? normEmail(data.user.email) : null;
}

async function stateOf(s: Session, proof: string | undefined): Promise<SetupState> {
  const linked = await findLinkedCustomer(s.api_client_id, s.account_ref);
  const bank = linked ? await defaultBankFor(linked.userId) : null;
  // A proof issued to one account never opens another account's screens.
  const ok = proofCountsFor(proofOk(s, proof), s.user_id, linked?.userId ?? null);
  const step = nextStep({ live: true, linked: !!linked, hasBank: !!bank, proofOk: ok });
  if (step === "done" && !s.completed_at) {
    const db = await admin();
    await db.from("embed_setup_sessions").update({ completed_at: new Date().toISOString() }).eq("id", s.id);
  }
  const email = linked && step === "identify" ? await accountEmail(linked.userId) : null;
  return {
    step,
    known: !!linked,
    emailHint: email ? hint(email) : null,
    // Bank name and last 4 digits only for the browser that proved the email.
    bank: step === "done" && ok && bank ? { institution: bank.institution, mask: bank.mask } : null,
  };
}

export async function setupState(token: string, proof?: string): Promise<SetupState> {
  const s = await loadSession(token);
  return s ? stateOf(s, proof) : EXPIRED;
}

/** Emails the 6-digit code: to the account's own email when the wallet ID is known, else to the entered one. */
export async function sendSetupCode(token: string, profile?: CustomerProfile) {
  const s = await loadSession(token);
  if (!s) throw new Error("This setup link expired. Go back to your wallet and start again.");
  if (s.codes_sent >= MAX_CODES_PER_SESSION) {
    throw new Error("Too many codes requested. Go back to your wallet and start the setup again.");
  }
  const linked = await findLinkedCustomer(s.api_client_id, s.account_ref);
  let email: string;
  let pending: CustomerProfile | null = null;
  if (linked) {
    const e = await accountEmail(linked.userId);
    if (!e) throw new Error("We couldn't find the email on this account. Please contact VectorPay.");
    email = e;
  } else {
    if (!profile) throw new Error("Please fill in your details.");
    pending = { ...profile, email: normEmail(profile.email), state: profile.state.toUpperCase() };
    email = pending.email;
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const nextCodeHash = codeHash(s.id, code);
  const db = await admin();
  // One transaction checks and increments both counters. The per-email count
  // covers every session and every server instance, so a fresh setup link or
  // simultaneous requests cannot reset or overwrite it.
  const { data: gate, error } = await db.rpc("embed_setup_send_code", {
    _session_id: s.id,
    _email: email,
    _email_hash: emailHash(email),
    _pending_profile: pending as never,
    _code_hash: nextCodeHash,
    _code_expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    _max_session: MAX_CODES_PER_SESSION,
    _max_email: MAX_CODES_PER_EMAIL_PER_HOUR,
  });
  if (error) {
    console.error("embed setup code-send gate failed", error.message);
    throw new Error("Couldn't send the code. Please try again.");
  }
  if (gate === "expired") throw new Error("This setup link expired. Go back to your wallet and start again.");
  if (gate === "session_limit") throw new Error("Too many codes requested. Go back to your wallet and start the setup again.");
  if (gate === "email_limit") throw new Error("Too many codes requested for this email. Please wait an hour and try again.");
  if (gate !== "ok") throw new Error("Couldn't send the code. Please try again.");
  // Use the counter committed by the atomic gate. Re-reading also prevents an
  // older concurrent request from emailing a code that has already been replaced.
  const sent = await loadSession(token);
  if (!sent || sent.code_hash !== nextCodeHash) {
    throw new Error("A newer code was requested. Please use the latest setup email.");
  }
  const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
  await sendTemplateEmail("checkout-code", email, {
    idempotencyKey: `embed-code-${s.id}-${sent.codes_sent}`,
    templateData: {
      code,
      name: pending?.fullName.split(" ")[0] ?? undefined,
      where: "in the bank setup form in your BeeKeeper wallet",
      ignore: "If you didn't start a bank setup, you can ignore this email.",
    },
  });
  return { emailHint: hint(email) };
}

/** The account that owns a confirmed email: the existing one, or a new one. */
async function accountForEmail(email: string): Promise<string> {
  const db = await admin();
  const { data: existing } = await db.rpc("user_id_by_email", { _email: email });
  if (existing) return existing as string;
  const { data: created, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (created?.user) return created.user.id;
  // Lost a race with another sign-up for the same email.
  const { data: again } = await db.rpc("user_id_by_email", { _email: email });
  if (again) return again as string;
  console.error("embed setup: account create failed", error?.message);
  throw new Error("We couldn't set up your account. Please try again.");
}

/**
 * Checks the emailed code. On success: finds or creates the account, saves the
 * details (first time only), links the wallet ID to the account and hands this
 * browser the proof that opens the bank step.
 */
export async function confirmSetupCode(token: string, code: string) {
  const s = await loadSession(token);
  if (!s) throw new Error("This setup link expired. Go back to your wallet and start again.");
  const db = await admin();
  if (!s.code_hash || !s.code_expires_at || !s.email || new Date(s.code_expires_at).getTime() < Date.now()) {
    throw new Error("That code expired. Request a new one.");
  }
  if (s.code_attempts >= MAX_CODE_ATTEMPTS) throw new Error("Too many wrong tries. Request a new code.");
  // Consume an attempt before comparing, including for a correct code. The
  // database increments atomically and enforces a shared per-email ceiling.
  const { data: gate, error: gateError } = await db.rpc("embed_setup_code_attempt", {
    _session_id: s.id,
    _email_hash: emailHash(s.email),
    _expected_code_hash: s.code_hash,
    _max_session: MAX_CODE_ATTEMPTS,
    _max_email: MAX_CODE_ATTEMPTS_PER_EMAIL,
  });
  if (gateError) {
    console.error("embed setup code-attempt gate failed", gateError.message);
    throw new Error("Couldn't check the code. Please try again.");
  }
  if (gate === "expired") throw new Error("That code expired. Request a new one.");
  if (gate === "session_limit") throw new Error("Too many wrong tries. Request a new code.");
  if (gate === "email_limit") throw new Error("Too many code checks for this email. Please wait 10 minutes and try again.");
  if (gate !== "ok") throw new Error("Couldn't check the code. Please try again.");
  if (!same(s.code_hash, codeHash(s.id, code.trim()))) {
    throw new Error("That code isn't right. Check the email and try again.");
  }

  const linked = await findLinkedCustomer(s.api_client_id, s.account_ref);
  let userId: string;
  if (linked) {
    // The code went to that account's own email, so this is its owner. Never
    // write setup_wallet here: only the session that created the link may set
    // it, including when an older code-made link has no wallet recorded.
    userId = linked.userId;
  } else {
    userId = await accountForEmail(s.email);
    const p = s.pending_profile as CustomerProfile | null;
    const { data: has } = await db.from("customer_profiles").select("user_id").eq("user_id", userId).maybeSingle();
    if (!has) {
      if (!p) throw new Error("Please fill in your details again.");
      const { error } = await db.from("customer_profiles").insert({
        user_id: userId,
        email: s.email,
        full_name: p.fullName,
        address_line1: p.addressLine1,
        address_line2: p.addressLine2 || null,
        city: p.city,
        state: p.state,
        postal_code: p.postalCode,
      });
      if (error) throw new Error("We couldn't save your details. Please try again.");
    }
    const { data: newLink, error: linkErr } = await db
      .from("wallet_links")
      .insert({
        user_id: userId,
        api_client_id: s.api_client_id,
        account_ref: s.account_ref,
        setup_wallet: s.wallet_address,
      })
      .select("id")
      .single();
    if (newLink) {
      // Security notice to the account owner, once per new link. Never blocks the link.
      const { notifyWalletLinked } = await import("@/lib/account/link-notice.server");
      await notifyWalletLinked(newLink.id);
    }
    if (linkErr || !newLink) {
      // Someone linked this wallet ID a moment ago; only continue if it was this account.
      const now = await findLinkedCustomer(s.api_client_id, s.account_ref);
      if (!now || now.userId !== userId) throw new Error("This wallet is already linked to another VectorPay account.");
    }
    // Earlier orders from this wallet ID now show on the customer's dashboard.
    await db
      .from("crypto_transactions")
      .update({ customer_user_id: userId })
      .eq("api_client_id", s.api_client_id)
      .eq("account_ref", s.account_ref)
      .is("customer_user_id", null);
  }

  const proof = randomBytes(32).toString("base64url");
  const verifiedAt = new Date().toISOString();
  const { error } = await db
    .from("embed_setup_sessions")
    .update({
      user_id: userId,
      proof_hash: proofHash(s.id, proof),
      verified_at: verifiedAt,
      code_hash: null,
      code_expires_at: null,
      pending_profile: null,
    })
    .eq("id", s.id);
  if (error) throw new Error("Something went wrong. Please try again.");
  const state = await stateOf({ ...s, user_id: userId, proof_hash: proofHash(s.id, proof), verified_at: verifiedAt }, proof);
  return { proof, state };
}

async function verifiedSession(token: string, proof: string) {
  const s = await loadSession(token);
  if (!s) throw new Error("This setup link expired. Go back to your wallet and start again.");
  if (!proofOk(s, proof) || !s.user_id) throw new Error("Please confirm your email again before connecting a bank.");
  // The bank step is only for accounts that have no payout bank yet — this form never swaps one.
  const linked = await findLinkedCustomer(s.api_client_id, s.account_ref);
  if (!linked || linked.userId !== s.user_id) throw new Error("This wallet isn't linked to your account. Start the setup again.");
  return { s, userId: s.user_id };
}

export async function startSetupBank(token: string, proof: string, redirectUri?: string) {
  const { userId } = await verifiedSession(token, proof);
  if (await defaultBankFor(userId)) throw new Error("Your bank is already connected.");
  const { createLinkToken } = await import("@/lib/plaid/plaid.server");
  const r = await createLinkToken(`vpu_${userId}`, redirectUri, { email: await accountEmail(userId) });
  return { linkToken: r.link_token };
}

export async function finishSetupBank(token: string, proof: string, publicToken: string, accountId?: string) {
  const { s, userId } = await verifiedSession(token, proof);
  if (!(await defaultBankFor(userId))) {
    const { verifyBank } = await import("@/lib/plaid/checkout.server");
    const b = await verifyBank(publicToken, accountId);
    const db = await admin();
    const { error } = await db.from("customer_banks").insert({
      user_id: userId,
      institution: b.institution,
      mask: b.mask,
      subtype: b.subtype,
      routing_last4: b.routingLast4,
      holder_names: b.holderNames,
      sealed_bank: b.sealedRef,
      is_default: true,
    });
    if (error) throw new Error("We couldn't save your bank. Please try again.");
  }
  return stateOf(s, proof);
}
