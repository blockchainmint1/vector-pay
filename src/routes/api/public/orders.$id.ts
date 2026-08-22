import { createFileRoute } from "@tanstack/react-router";
import { authenticatePartner, serializeOrder, type OrderRow } from "@/lib/partner-api.server";

const ORDER_SELECT =
  "id, direction, status, merchant_name, asset, asset_amount, usd_amount, rate, fee_usd, fee_bps, discount_bps, account_ref, external_reference, occurred_at, updated_at, status_history";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/public/orders/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const client = await authenticatePartner(request);
        if (!client) return json({ error: "unauthorized" }, 401);

        const id = params.id;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const query = supabaseAdmin
          .from("crypto_transactions")
          .select(ORDER_SELECT)
          .eq("api_client_id", client.id);

        const { data, error } = UUID.test(id)
          ? await query.eq("id", id).maybeSingle()
          : await query.eq("external_reference", id).maybeSingle();

        if (error) return json({ error: "read_failed" }, 500);
        if (!data) return json({ error: "not_found" }, 404);

        const row = data as OrderRow & { status_history: unknown };
        return json({ order: { ...serializeOrder(row), status_history: row.status_history } });
      },
    },
  },
});
