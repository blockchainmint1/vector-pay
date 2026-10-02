// Server-only Plaid REST client for VectorPay bank verification and ACH.
//
// Nothing here may ever run in the browser: it holds PLAID_SECRET and it is the
// only place raw account / routing numbers exist. The browser receives a masked
// summary plus a sealed (AES-256-GCM) reference the server alone can reopen.
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

const HOSTS: Record<string, string> = {
  sandbox: "https://sandbox.plaid.com",
  production: "https://production.plaid.com",
};

function env(name: string): string {
  return process.env[name] ?? "";
}

function plaidHost(): string {
  const e = (env("PLAID_ENV") || "production").toLowerCase();
  return HOSTS[e] ?? HOSTS["production"]!;
}

export function plaidEnvName(): string {
  const e = (env("PLAID_ENV") || "production").toLowerCase();
  return HOSTS[e] ? e : "production";
}

/** Plaid secrets differ per environment; support both split and single naming. */
function plaidSecret(): string {
  const envName = plaidEnvName();
  return (
    env(envName === "sandbox" ? "PLAID_SANDBOX_SECRET" : "PLAID_PRODUCTION_SECRET") ||
    env("PLAID_SECRET")
  );
}

function creds(): { clientId: string; secret: string } {
  const clientId = env("PLAID_CLIENT_ID");
  const secret = plaidSecret();
  if (!clientId || !secret) {
    throw new Error("Bank verification isn't configured yet. Please try again later.");
  }
  return { clientId, secret };
}

export function plaidConfigured(): boolean {
  return Boolean(env("PLAID_CLIENT_ID") && plaidSecret());
}


export function sealConfigured(): boolean {
  return Boolean(env("TOPUP_RECORD_SECRET"));
}

type PlaidError = { error_code?: string; error_message?: string; display_message?: string };

async function plaid<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const { clientId, secret } = creds();
  let res: Response;
  try {
    res = await fetch(`${plaidHost()}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_id: clientId, secret, ...body }),
    });
  } catch {
    throw new Error("Couldn't reach the bank verification service. Try again in a moment.");
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("The bank verification service returned an unexpected response.");
  }
  if (!res.ok) {
    const e = json as PlaidError;
    console.error(`Plaid ${path} ${res.status}: ${e.error_code ?? ""} ${e.error_message ?? ""}`);
    throw new Error(
      e.display_message ||
        (e.error_code === "ITEM_LOGIN_REQUIRED"
          ? "Your bank needs you to sign in again. Re-link the account and retry."
          : "Your bank couldn't be verified right now. Please try another account or try again later."),
    );
  }
  return json as T;
}

/* ─── Sealed bank record ───────────────────────────────────────────── */

function sealKey(): Buffer {
  const raw = env("TOPUP_RECORD_SECRET");
  if (!raw) throw new Error("Checkout isn't fully configured yet. Please try again later.");
  const buf = Buffer.from(raw, "base64");
  return buf.length === 32 ? buf : createHash("sha256").update(raw).digest();
}

export function seal(value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", sealKey(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}

export function unseal<T>(stored: string): T {
  const buf = Buffer.from(stored, "base64");
  const d = createDecipheriv("aes-256-gcm", sealKey(), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"),
  ) as T;
}

/* ─── Plaid calls ───────────────────────────────────────────────────── */

export async function createLinkToken(
  clientUserId: string,
  redirectUri?: string,
  contact?: { phone?: string | null; email?: string | null },
) {
  // A verified phone lets Plaid skip its returning-user SMS step.
  const phone = (contact?.phone ?? "").trim();
  const email = (contact?.email ?? "").trim();
  const base = {
    client_name: "VectorPay",
    language: "en",
    country_codes: ["US"],
    user: {
      client_user_id: clientUserId,
      ...(/^\+[1-9]\d{7,14}$/.test(phone) ? { phone_number: phone } : {}),
      ...(email.includes("@") ? { email_address: email } : {}),
    },
    products: ["auth"],
    // Plaid rejects non-HTTPS redirect URIs; local dev simply omits it.
    ...(redirectUri && redirectUri.startsWith("https://") ? { redirect_uri: redirectUri } : {}),
  };

  const optional = env("PLAID_OPTIONAL_PRODUCTS")
    .split(",")
    .map((p) => p.trim().toLowerCase())
    // identity is fetched separately and degrades on its own; requesting it in
    // Link fails outright when the account isn't entitled to it.
    .filter((p) => p && p !== "identity");
  // Fallbacks: drop optional products, then drop a redirect_uri that isn't
  // registered in the Plaid dashboard (only OAuth banks need it).
  const { redirect_uri: _r, ...noRedirect } = base as typeof base & { redirect_uri?: string };
  const attempts: Record<string, unknown>[] = [
    ...(optional.length ? [{ ...base, optional_products: optional }] : []),
    base,
    ...(redirectUri ? [noRedirect] : []),
  ];
  let last: unknown;
  for (const body of attempts) {
    try {
      return await plaid<{ link_token: string; expiration: string }>("/link/token/create", body);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

export function exchangePublicToken(publicToken: string) {
  return plaid<{ access_token: string; item_id: string }>("/item/public_token/exchange", {
    public_token: publicToken,
  });
}

interface AuthAccount {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  subtype?: string | null;
  type?: string | null;
  balances?: {
    available?: number | null;
    current?: number | null;
    iso_currency_code?: string | null;
  };
}

export function authGet(accessToken: string) {
  return plaid<{
    accounts: AuthAccount[];
    numbers: {
      ach: { account_id: string; account: string; routing: string; wire_routing?: string | null }[];
    };
    item: { institution_id?: string | null };
  }>("/auth/get", { access_token: accessToken });
}

export function balanceGet(accessToken: string, accountId: string) {
  return plaid<{ accounts: AuthAccount[] }>("/accounts/balance/get", {
    access_token: accessToken,
    options: { account_ids: [accountId] },
  });
}

export async function identityGet(accessToken: string, accountId: string) {
  try {
    const r = await plaid<{ accounts: { account_id: string; owners: { names: string[] }[] }[] }>(
      "/identity/get",
      { access_token: accessToken, options: { account_ids: [accountId] } },
    );
    const acct = r.accounts.find((a) => a.account_id === accountId);
    return acct?.owners.flatMap((o) => o.names) ?? [];
  } catch {
    // Identity may not be entitled; the gate degrades instead of failing.
    return [];
  }
}

export async function institutionName(institutionId?: string | null) {
  if (!institutionId) return null;
  try {
    const r = await plaid<{ institution: { name: string } }>("/institutions/get_by_id", {
      institution_id: institutionId,
      country_codes: ["US"],
    });
    return r.institution.name;
  } catch {
    return null;
  }
}

export interface SignalResult {
  scoreCustomerInitiated: number | null;
  scoreBankInitiated: number | null;
  decision: "allow" | "review" | "decline" | "unavailable";
}

/** Plaid Signal: ACH return-risk scoring. Degrades to "unavailable" if not entitled. */
export async function signalEvaluate(args: {
  accessToken: string;
  accountId: string;
  clientTransactionId: string;
  amount: number;
}): Promise<SignalResult> {
  try {
    const r = await plaid<{
      scores?: {
        customer_initiated_return_risk?: { score?: number };
        bank_initiated_return_risk?: { score?: number };
      };
    }>("/signal/evaluate", {
      access_token: args.accessToken,
      account_id: args.accountId,
      client_transaction_id: args.clientTransactionId.slice(0, 36),
      amount: args.amount,
      user_present: true,
    });
    const ci = r.scores?.customer_initiated_return_risk?.score ?? null;
    const bi = r.scores?.bank_initiated_return_risk?.score ?? null;
    const worst = Math.max(ci ?? 0, bi ?? 0);
    // Plaid scores run 1–99; higher = more likely to be returned.
    const decision =
      ci === null && bi === null
        ? "unavailable"
        : worst >= 80
          ? "decline"
          : worst >= 60
            ? "review"
            : "allow";
    return { scoreCustomerInitiated: ci, scoreBankInitiated: bi, decision };
  } catch {
    return { scoreCustomerInitiated: null, scoreBankInitiated: null, decision: "unavailable" };
  }
}
