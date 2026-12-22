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
 *
 * Each wallet can use its own secret (e.g. BEEKEEPER_WEBHOOK_SECRET or
 * CRYPTOPOP_WEBHOOK_SECRET). If that isn't set we fall back to a shared
 * WALLET_WEBHOOK_SECRET so a single secret can cover every wallet you control.
 *
 * Accepted signature headers (case-insensitive):
 *   X-Partner-Signature, X-VectorPay-Signature,
 *   X-Beekeeper-Signature, X-Cryptopop-Signature
 * (sha256=<hex> prefix is accepted).
 */
export async function authenticateSignedPartner(
  request: Request,
  rawBody: string,
  secretEnvNames?: string[],
): Promise<PartnerClient | null> {
  const walletSpecific = secretEnvNames?.length
    ? secretEnvNames
    : ["BEEKEEPER_WEBHOOK_SECRET", "BEEKEEPER_WEBHOOK"];
  const sharedFallback = ["WEBHOOK_SECRET", "WALLET_WEBHOOK_SECRET", "SHARED_WEBHOOK_SECRET"];
  // Each wallet can also hold its own key, saved here as WALLET_PARTNER_<NAME>
  // (the wallet stores the same value as VECTORPAY_KEY). Any of them is accepted,
  // so one wallet's key can be replaced without touching the others.
  // Pop Wallet's addresses only take a Pop key and the others never do, so a
  // wallet still can't act as another.
  const popEndpoint = walletSpecific.some((n) => n.includes("CRYPTOPOP"));
  const perWallet = Object.keys(process.env)
    .filter((name) => name.startsWith("WALLET_PARTNER_") && name.includes("POP") === popEndpoint)
    .sort();
  const secrets = [...perWallet, ...walletSpecific, ...sharedFallback]
    .map((name) => process.env[name]?.trim())
    .filter((v): v is string => !!v);
  if (!secrets.length) return null;

  const header =
    request.headers.get("x-partner-signature") ??
    request.headers.get("x-vectorpay-signature") ??
    request.headers.get("x-beekeeper-signature") ??
    request.headers.get("x-cryptopop-signature") ??
    "";
  const provided = header.trim().replace(/^sha256=/i, "");
  if (!provided) return null;

  const matches = secrets.some((secret) =>
    safeEqualHex(provided.toLowerCase(), createHmac("sha256", secret).update(rawBody).digest("hex")),
  );
  if (!matches) return null;

  // Partner identity comes only from which endpoint/secret verified the request —
  // never from a header the caller controls, so one wallet can't act as another.
  const isCryptopop = secretEnvNames?.some((n) => n.includes("CRYPTOPOP")) ?? false;
  const partnerName = isCryptopop ? "CryptoPop Wallet" : "Beekeeper Wallet";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Always the same row for a wallet: the oldest. (A single-row lookup here used
  // to come back empty once two rows existed, so every request made another.)
  const findPartner = async () => {
    const { data } = await supabaseAdmin
      .from("api_clients")
      .select("id, name, callback_url, callback_secret, active")
      .eq("name", partnerName)
      .like("key_prefix", "sig\\_%")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1);
    return data?.[0] ?? null;
  };
  const existing = await findPartner();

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

  if (error || !created) {
    // Another request created the row first (names are unique for signed wallets).
    const raced = await findPartner();
    return raced?.active ? (raced as PartnerClient) : null;
  }
  return created as PartnerClient;
}

const ORDER_SELECT =
  "id, direction, status, merchant_name, asset, asset_amount, usd_amount, rate, fee_usd, fee_bps, discount_bps, account_ref, external_reference, occurred_at, updated_at";

const num = z.union([z.number(), z.string()]).transform((v) => Number(v));

/** Lenient shape: accepts the common field aliases wallet partners send. */
const handoffSchema = z
  .object({
    side: z.string().optional(),
    type: z.string().optional(),
    direction: z.string().optional(),
    reference: z.string().optional(),
    order_id: z.string().optional(),
    external_reference: z.string().optional(),
    account_ref: z.string().optional(),
    user_id: z.string().optional(),
    customer_name: z.string().optional(),
    name: z.string().optional(),
    customer_email: z.string().optional(),
    email: z.string().optional(),
    asset: z.string().optional(),
    chain: z.string().optional(),
    network: z.string().optional(),
    destination_address: z.string().optional(),
    address: z.string().optional(),
    asset_amount: num.optional(),
    amount: num.optional(),
    usd_amount: num.optional(),
    amount_usd: num.optional(),
    total_usd: num.optional(),
    rate: num.optional(),
    fee_usd: num.optional(),
    customer_phone: z.string().optional(),
    phone: z.string().optional(),
    return_url: z.string().optional(),
    redirect_url: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** Builds a POST handler for a wallet partner handoff endpoint. */
export function createWalletHandoffHandler(
  source: string,
  defaultPartnerName: string,
  secretEnvNames?: string[],
) {
  return async ({ request }: { request: Request }) => {
    const rawBody = await request.text();
    const client = await authenticateSignedPartner(request, rawBody, secretEnvNames);
    if (!client) return json({ error: "unauthorized" }, 401);

    let raw: unknown;
    try {
      raw = JSON.parse(rawBody);
    } catch {
      return json({ error: "invalid_json" }, 400);
    }

    const parsed = handoffSchema.safeParse(raw);
    if (!parsed.success) {
      return json({ error: "invalid_request", details: parsed.error.issues }, 400);
    }
    const body = parsed.data;

    const sideRaw = (body.side ?? body.type ?? body.direction ?? "").toLowerCase();
    if (!sideRaw) return json({ error: "missing_side" }, 400);
    const direction =
      sideRaw === "buy" || sideRaw === "topup" || sideRaw === "deposit" ? "topup" : "cashout";

    const reference = body.reference ?? body.order_id ?? body.external_reference ?? "";
    if (!reference) return json({ error: "missing_reference" }, 400);

    // Gross, fee-inclusive total the customer's bank is debited.
    const usdAmount =
      body.usd_amount ?? body.total_usd ?? body.amount_usd ?? body.amount ?? 0;
    if (!Number.isFinite(usdAmount) || usdAmount <= 0) {
      return json({ error: "invalid_usd_amount" }, 400);
    }

    const accountRef = body.account_ref ?? body.user_id ?? null;
    // Linked VectorPay account: identity comes from the account, not the order.
    const { findLinkedCustomer } = await import("@/lib/account/links.server");
    const linked = await findLinkedCustomer(client.id, accountRef);
    const customerName = linked?.profile?.full_name ?? body.customer_name ?? body.name ?? `${client.name} customer`;
    const customerEmail = linked?.profile?.email ?? body.customer_email ?? body.email ?? null;
    const asset = (body.asset ?? "USDT").toUpperCase();
    const origin = new URL(request.url).origin;
    const linkInfo = { link_required: !linked, signup_url: linked ? null : `${origin}/account` };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existing } = await supabaseAdmin
      .from("crypto_transactions")
      .select(ORDER_SELECT)
      .eq("api_client_id", client.id)
      .eq("external_reference", reference)
      .maybeSingle();

    const checkoutBase = `${new URL(request.url).origin}/checkout`;
    const checkoutUrl = (orderId: string) =>
      `${checkoutBase}?order_id=${encodeURIComponent(orderId)}&reference=${encodeURIComponent(
        reference,
      )}&usd_amount=${encodeURIComponent(String(usdAmount))}${
        accountRef ? `&account_ref=${encodeURIComponent(accountRef)}` : ""
      }`;

    // Cash-outs: tell the wallet up front whether we already hold this
    // customer's payout bank, so it can show "Send to Chase ••1234" and only
    // release the customer's coins once a bank is on file.
    const payoutBank =
      direction === "cashout"
        ? await (async () => {
            const { findSavedBank, viewOf } = await import("@/lib/plaid/saved-banks.server");
            return viewOf(await findSavedBank(client.id, accountRef, customerEmail));
          })()
        : null;
    const bankInfo = {
      ...linkInfo,
      ...(direction === "cashout" ? { payout_bank: payoutBank, bank_required: !payoutBank } : {}),
    };

    if (existing) {
      const row = existing as OrderRow;
      // Proof-before-send: the wallet re-posts the same order with txids once coins move.
      const again = (body as { transfers?: unknown }).transfers;
      if (direction === "cashout" && Array.isArray(again) && again.length) {
        try {
          const { recordTransfers, verifyCashoutOrder } = await import("@/lib/cashout/verify.server");
          await recordTransfers(supabaseAdmin, row.id, again.slice(0, 50) as never);
          await verifyCashoutOrder(row.id);
        } catch (e) {
          console.error("[cashout] repeat transfer verification failed", e);
        }
      }
      return json(
        {
          order: serializeOrder(row),
          checkout_url: checkoutUrl(row.id),
          ...bankInfo,
          idempotent: true,
        },
        200,
      );
    }

    // BeeKeeper cash-outs are fee-free; everything else uses the account's
    // tier. The wallet quotes the fee on top of the asset value (a $100 order
    // of asset debits $101), so usd_amount is the gross total and a fee the
    // wallet omits is backed out of it rather than added on top.
    const { orderFeeTier, orderFeeUsd } = await import("@/lib/partner-fees");
    const tier = await resolveFeeTier(accountRef);
    const { feeBps, discountBps } = orderFeeTier(source, direction, tier);
    const feeUsd = orderFeeUsd(source, direction, usdAmount, tier, body.fee_usd);

    const rate =
      Number.isFinite(body.rate ?? NaN) && (body.rate as number) > 0
        ? (body.rate as number)
        : 1;
    const netUsd = Math.max(0, usdAmount - feeUsd);
    const assetAmount = Number.isFinite(body.asset_amount ?? NaN)
      ? (body.asset_amount as number)
      : Math.round((netUsd / rate) * 1e8) / 1e8;

    const now = new Date().toISOString();

    const { data: row, error } = await supabaseAdmin
      .from("crypto_transactions")
      .insert({
        direction,
        status: "pending",
        merchant_name: customerName,
        merchant_email: customerEmail,
        asset,
        chain: (body.chain ?? body.network ?? asset).toLowerCase(),
        destination_address: body.destination_address ?? body.address ?? null,
        asset_amount: assetAmount,
        usd_amount: usdAmount,
        rate: body.rate ?? null,
        fee_usd: feeUsd,
        fee_bps: feeBps,
        discount_bps: discountBps,
        account_ref: accountRef,
        external_reference: reference,
        api_client_id: client.id,
        source,
        customer_user_id: linked?.userId ?? null,
        customer_verified_at: linked ? now : null,
        payload: {
          ...(linked?.profile
            ? {
                customer_address: {
                  line1: linked.profile.address_line1,
                  line2: linked.profile.address_line2,
                  city: linked.profile.city,
                  state: linked.profile.state,
                  postal_code: linked.profile.postal_code,
                  country: linked.profile.country,
                },
              }
            : {}),
          ...(body as Record<string, unknown>),
          ...((body.metadata ?? {}) as Record<string, unknown>),
          customer_phone: body.customer_phone ?? body.phone ?? null,
          return_url: body.return_url ?? body.redirect_url ?? null,
        } as never,
        occurred_at: now,
        status_history: [{ status: "pending", at: now, by: client.name }],
      })
      .select(ORDER_SELECT)
      .single();

    if (error) return json({ error: "create_failed", message: error.message }, 500);

    const created = row as OrderRow;
    {
      const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
      await emailOrderUpdate(created.id, "pending");
    }
    {
      const { alertNewOrder } = await import("@/lib/alerts/telegram.server");
      await alertNewOrder({
        direction, reference, source, name: customerName, email: customerEmail, asset,
        assetAmount, chain: body.chain ?? body.network ?? asset, usd: usdAmount, fee: feeUsd,
      });
    }

    // Cash-outs: record each signed transfer and try to verify it on chain right away.
    const transfers = (body as { transfers?: unknown }).transfers;
    if (direction === "cashout" && Array.isArray(transfers) && transfers.length) {
      try {
        const { recordTransfers, verifyCashoutOrder } = await import("@/lib/cashout/verify.server");
        await recordTransfers(supabaseAdmin, created.id, transfers.slice(0, 50) as never);
        await verifyCashoutOrder(created.id);
      } catch (e) {
        console.error("[cashout] transfer verification failed", e);
      }
    }

    return json(
      { order: serializeOrder(created), checkout_url: checkoutUrl(created.id), ...bankInfo },
      201,
    );
  };
}
