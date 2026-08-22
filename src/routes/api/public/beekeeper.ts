import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  authenticateSignedPartner,
  feeFromGross,
  resolveFeeTier,
  serializeOrder,
  type OrderRow,
} from "@/lib/partner-api.server";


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
    // Where the wallet wants the customer sent after checkout completes,
    // e.g. https://wallet.example/wallet/order/BK-XXXX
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

export const Route = createFileRoute("/api/public/beekeeper")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const client = await authenticateSignedPartner(request, rawBody);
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
        const customerName = body.customer_name ?? body.name ?? "Beekeeper customer";
        const customerEmail = body.customer_email ?? body.email ?? null;
        const asset = (body.asset ?? "USDT").toUpperCase();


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

        if (existing) {
          const row = existing as OrderRow;
          return json(
            {
              order: serializeOrder(row),
              checkout_url: checkoutUrl(row.id),
              idempotent: true,
            },
            200,
          );
        }

        const { feeBps, discountBps } = await resolveFeeTier(accountRef);
        // The wallet quotes the fee on top of the asset value: a $100 order of
        // asset debits $101. So usd_amount is the gross, fee-inclusive total —
        // when the wallet omits the fee we back it out of that total rather
        // than charging a second fee on top.
        const feeUsd =
          body.fee_usd !== undefined && Number.isFinite(body.fee_usd)
            ? (body.fee_usd as number)
            : feeFromGross(usdAmount, feeBps, discountBps);

        const rate = Number.isFinite(body.rate ?? NaN) && (body.rate as number) > 0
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
            source: "beekeeper",
            // Keep the wallet's full payload (plus any metadata) so ops can see
            // everything sent and checkout can prefill contact details.
            payload: {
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
        return json(
          { order: serializeOrder(created), checkout_url: checkoutUrl(created.id) },
          201,
        );
      },
    },
  },
});
