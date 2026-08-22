import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  authenticatePartner,
  authenticateSignedPartner,
  effectiveFee,
  resolveFeeTier,
  serializeOrder,
  type OrderRow,
} from "@/lib/partner-api.server";

const ORDER_SELECT =
  "id, direction, status, merchant_name, asset, asset_amount, usd_amount, rate, fee_usd, fee_bps, discount_bps, account_ref, external_reference, occurred_at, updated_at";

const createOrderSchema = z.object({
  side: z.enum(["buy", "sell", "topup", "cashout"]),
  reference: z.string().trim().min(1).max(200),
  account_ref: z.string().trim().min(1).max(200),
  customer_name: z.string().trim().min(1).max(200),
  customer_email: z.string().trim().email().max(200).optional(),
  asset: z.string().trim().min(1).max(20).default("USDT"),
  asset_amount: z.number().nonnegative().max(1_000_000_000),
  usd_amount: z.number().nonnegative().max(1_000_000_000),
  rate: z.number().nonnegative().max(1_000_000_000).optional(),
  status: z.enum(["pending", "completed", "failed", "cancelled"]).default("pending"),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const Route = createFileRoute("/api/public/orders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const client =
          (await authenticatePartner(request)) ??
          (await authenticateSignedPartner(request, rawBody));
        if (!client) return json({ error: "unauthorized" }, 401);

        let raw: unknown;
        try {
          raw = JSON.parse(rawBody);
        } catch {
          return json({ error: "invalid_json" }, 400);
        }

        const parsed = createOrderSchema.safeParse(raw);
        if (!parsed.success) {
          return json({ error: "invalid_request", details: parsed.error.issues }, 400);
        }
        const order = parsed.data;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: existing } = await supabaseAdmin
          .from("crypto_transactions")
          .select(ORDER_SELECT)
          .eq("api_client_id", client.id)
          .eq("external_reference", order.reference)
          .maybeSingle();

        if (existing) {
          return json({ order: serializeOrder(existing as OrderRow), idempotent: true }, 200);
        }

        const { feeBps, discountBps } = await resolveFeeTier(order.account_ref);
        const feeUsd = effectiveFee(order.usd_amount, feeBps, discountBps);
        const direction = order.side === "buy" || order.side === "topup" ? "topup" : "cashout";
        const now = new Date().toISOString();

        const { data: row, error } = await supabaseAdmin
          .from("crypto_transactions")
          .insert({
            direction,
            status: order.status,
            merchant_name: order.customer_name,
            merchant_email: order.customer_email ?? null,
            asset: order.asset.toUpperCase(),
            asset_amount: order.asset_amount,
            usd_amount: order.usd_amount,
            rate: order.rate ?? null,
            fee_usd: feeUsd,
            fee_bps: feeBps,
            discount_bps: discountBps,
            account_ref: order.account_ref,
            external_reference: order.reference,
            api_client_id: client.id,
            source: "api",
            payload: (order.metadata ?? null) as never,
            occurred_at: now,
            status_history: [{ status: order.status, at: now, by: client.name }],
          })
          .select(ORDER_SELECT)
          .single();

        if (error) return json({ error: "create_failed", message: error.message }, 500);
        return json({ order: serializeOrder(row as OrderRow) }, 201);
      },

      GET: async ({ request }) => {
        const client = await authenticatePartner(request);
        if (!client) return json({ error: "unauthorized" }, 401);

        const url = new URL(request.url);
        const accountRef = url.searchParams.get("account_ref");
        const limitParam = Number(url.searchParams.get("limit") ?? 50);
        const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        let query = supabaseAdmin
          .from("crypto_transactions")
          .select(ORDER_SELECT)
          .eq("api_client_id", client.id)
          .order("occurred_at", { ascending: false })
          .limit(limit);

        if (accountRef) query = query.eq("account_ref", accountRef);

        const { data, error } = await query;
        if (error) return json({ error: "read_failed" }, 500);
        return json({ orders: (data ?? []).map((row) => serializeOrder(row as OrderRow)) });
      },
    },
  },
});
