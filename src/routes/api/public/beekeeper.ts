import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

const orderSchema = z.object({
  // "buy" (merchant buys crypto / funds account) -> topup
  // "sell" (merchant sells crypto / withdraws) -> cashout
  side: z.enum(["buy", "sell", "topup", "cashout"]),
  order_id: z.string().trim().min(1).max(200),
  status: z.enum(["pending", "completed", "failed", "cancelled"]).default("pending"),
  merchant_name: z.string().trim().min(1).max(200),
  merchant_email: z.string().trim().email().max(200).optional(),
  asset: z.string().trim().min(1).max(20).default("USDT"),
  asset_amount: z.coerce.number().nonnegative().max(1_000_000_000),
  usd_amount: z.coerce.number().nonnegative().max(1_000_000_000),
  rate: z.coerce.number().nonnegative().max(1_000_000_000).optional(),
  fee_usd: z.coerce.number().nonnegative().max(1_000_000).default(0),
  notes: z.string().trim().max(2000).optional(),
  occurred_at: z.string().trim().max(40).optional(),
});

function verify(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const provided = signature.replace(/^sha256=/, "").trim();
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/public/beekeeper")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["BEEKEEPER_WEBHOOK_SECRET"];
        if (!secret) {
          return new Response("Webhook not configured", { status: 503 });
        }

        const rawBody = await request.text();
        const signature =
          request.headers.get("x-beekeeper-signature") ?? request.headers.get("x-signature");

        if (!verify(rawBody, signature, secret)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let parsed: z.infer<typeof orderSchema>;
        try {
          parsed = orderSchema.parse(JSON.parse(rawBody));
        } catch {
          return new Response("Invalid payload", { status: 400 });
        }

        const direction =
          parsed.side === "buy" || parsed.side === "topup" ? "topup" : "cashout";

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { error } = await supabaseAdmin.from("crypto_transactions").upsert(
          {
            direction,
            status: parsed.status,
            merchant_name: parsed.merchant_name,
            merchant_email: parsed.merchant_email ?? null,
            asset: parsed.asset.toUpperCase(),
            asset_amount: parsed.asset_amount,
            usd_amount: parsed.usd_amount,
            rate: parsed.rate ?? null,
            fee_usd: parsed.fee_usd,
            external_reference: parsed.order_id,
            source: "beekeeper",
            notes: parsed.notes ?? null,
            payload: JSON.parse(rawBody),
            occurred_at: parsed.occurred_at
              ? new Date(parsed.occurred_at).toISOString()
              : new Date().toISOString(),
          },
          { onConflict: "source,external_reference" },
        );

        if (error) {
          console.error("Beekeeper webhook write failed", error);
          return new Response("Storage error", { status: 500 });
        }

        return Response.json({ ok: true, order_id: parsed.order_id, direction });
      },
    },
  },
});
