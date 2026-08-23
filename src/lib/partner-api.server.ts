import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { z } from "zod";

export type PartnerClient = {
  id: string;
  name: string;
  callback_url: string | null;
  callback_secret: string | null;
  active: boolean;
};

export function hashKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

export function generateApiKey() {
  const prefix = randomBytes(4).toString("hex");
  const secret = randomBytes(24).toString("base64url");
  const key = `vp_live_${prefix}_${secret}`;
  return { key, prefix, keyHash: hashKey(key) };
}

export function generateCallbackSecret() {
  return randomBytes(32).toString("hex");
}

function safeEqualHex(a: string, b: string) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function bearerToken(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? "";
}

/** Resolves an API key to an active partner client, or null. */
export async function authenticatePartner(request: Request): Promise<PartnerClient | null> {
  const token = bearerToken(request);
  if (!token.startsWith("vp_live_")) return null;

  const prefix = token.split("_")[2] ?? "";
  if (!prefix) return null;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("api_clients")
    .select("id, name, key_hash, callback_url, callback_secret, active")
    .eq("key_prefix", prefix)
    .maybeSingle();

  if (error || !data || !data.active) return null;
  if (!safeEqualHex(hashKey(token), data.key_hash)) return null;

  void supabaseAdmin
    .from("api_clients")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id)
    .then(() => undefined);

  return {
    id: data.id,
    name: data.name,
    callback_url: data.callback_url,
    callback_secret: data.callback_secret,
    active: data.active,
  };
}

/** Fee/discount basis points we apply for an account reference. */
/** Standard partner pricing when no account-specific tier exists: 1%. */
export const DEFAULT_FEE_BPS = 100;

export async function resolveFeeTier(accountRef: string | null) {
  if (!accountRef) return { feeBps: DEFAULT_FEE_BPS, discountBps: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("fee_tiers")
    .select("fee_bps, discount_bps")
    .eq("account_ref", accountRef)
    .maybeSingle();
  return {
    feeBps: data?.fee_bps ?? DEFAULT_FEE_BPS,
    discountBps: data?.discount_bps ?? 0,
  };
}

export function effectiveFee(usdAmount: number, feeBps: number, discountBps: number) {
  const netBps = Math.max(0, feeBps - discountBps);
  return Math.round(usdAmount * netBps) / 10000;
}

/**
 * Fee carved out of a gross, fee-inclusive total. Wallets quote the fee on top
 * of the asset value ($100 of asset -> $101 debited), so when they send only
 * the total we back the fee out of it instead of adding a second fee.
 */
export function feeFromGross(grossUsd: number, feeBps: number, discountBps: number) {
  const netBps = Math.max(0, feeBps - discountBps);
  if (netBps === 0) return 0;
  return Math.round((grossUsd * netBps * 100) / (10000 + netBps)) / 100;
}


export type OrderRow = {
  id: string;
  direction: string;
  status: string;
  merchant_name: string;
  asset: string;
  asset_amount: number;
  usd_amount: number;
  rate: number | null;
  fee_usd: number;
  fee_bps: number;
  discount_bps: number;
  account_ref: string | null;
  external_reference: string | null;
  occurred_at: string;
  updated_at: string;
};

export function serializeOrder(row: OrderRow) {
  return {
    order_id: row.id,
    side: row.direction === "topup" ? "buy" : "sell",
    status: row.status,
    account_ref: row.account_ref,
    reference: row.external_reference,
    asset: row.asset,
    asset_amount: Number(row.asset_amount),
    usd_amount: Number(row.usd_amount),
    rate: row.rate === null ? null : Number(row.rate),
    fee_usd: Number(row.fee_usd),
    fee_bps: row.fee_bps,
    discount_bps: row.discount_bps,
    created_at: row.occurred_at,
    updated_at: row.updated_at,
  };
}

/** Notifies the partner of a status change (HMAC-SHA256 over the raw body). */
export async function notifyPartner(
  client: { callback_url: string | null; callback_secret: string | null },
  payload: unknown,
) {
  if (!client.callback_url || !client.callback_secret) return;
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", client.callback_secret).update(body).digest("hex");
  try {
    await fetch(client.callback_url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VectorPay-Signature": signature,
      },
      body,
    });
  } catch {
    // Delivery failures are non-fatal; partners can poll GET /api/public/orders/:id
  }
}

/**
 * Shared-secret authentication for wallet partners that sign the raw request
 * body with HMAC-SHA256 instead of holding a VectorPay API key.
 * Header: X-Beekeeper-Signature: <hex> (sha256=<hex> also accepted).
 */
export async function authenticateSignedPartner(
  request: Request,
  rawBody: string,
): Promise<PartnerClient | null> {
  // Secret has been stored under both names; accept either.
  const secret =
    process.env['BEEKEEPER_WEBHOOK_SECRET'] || process.env['BEEKEEPER_WEBHOOK'];
  if (!secret) return null;

  const header =
    request.headers.get("x-beekeeper-signature") ??
    request.headers.get("x-vectorpay-signature") ??
    "";
  const provided = header.trim().replace(/^sha256=/i, "");
  if (!provided) return null;

  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  if (!safeEqualHex(provided.toLowerCase(), expected)) return null;

  const partnerName = request.headers.get("x-partner-name")?.trim() || "Beekeeper Wallet";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: existing } = await supabaseAdmin
    .from("api_clients")
    .select("id, name, callback_url, callback_secret, active")
    .eq("name", partnerName)
    .maybeSingle();

  if (existing) return existing.active ? (existing as PartnerClient) : null;

  const { data: created, error } = await supabaseAdmin
    .from("api_clients")
    .insert({
      name: partnerName,
      key_prefix: `sig_${randomBytes(3).toString("hex")}`,
      key_hash: hashKey(randomBytes(32).toString("hex")),
      active: true,
    })
    .select("id, name, callback_url, callback_secret, active")
    .single();

  if (error || !created) return null;
  return created as PartnerClient;
}
