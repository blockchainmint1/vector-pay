// Honest Money pushes member changes here (status, name, phone, email).
import { createFileRoute } from "@tanstack/react-router";

const STATUSES = ["active", "blocked", "ban", "oceanfront"] as const;

export const Route = createFileRoute("/api/public/minehme/profile-update")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { hmeSecret, safeEqual, findUserByMinerId, HME_SITE_CODE } = await import("@/lib/sso.server");
        const key = hmeSecret();
        const h = request.headers;
        const given =
          h.get("x-minehme-secret") || h.get("x-minetxc-secret") ||
          (h.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!key || !given || !safeEqual(given, key)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        // Per-site keys: the site header must name us, never another site.
        const site = h.get("x-hme-site");
        if (site !== null && site !== HME_SITE_CODE)
          return Response.json({ ok: false, error: "wrong_site" }, { status: 403 });

        let b: { minerId?: unknown; status?: unknown; fullName?: unknown; mobile?: unknown; newEmail?: unknown };
        try { b = await request.json(); } catch { return Response.json({ ok: false, error: "bad_json" }, { status: 400 }); }
        const minerId = typeof b.minerId === "string" ? b.minerId : "";
        if (!minerId) return Response.json({ ok: false, error: "missing_minerId" }, { status: 400 });
        if (b.status !== undefined && !STATUSES.includes(b.status as never))
          return Response.json({ ok: false, error: "bad_status" }, { status: 400 });
        if (b.newEmail !== undefined && (typeof b.newEmail !== "string" || !b.newEmail.includes("@")))
          return Response.json({ ok: false, error: "bad_email" }, { status: 400 });

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const user = await findUserByMinerId(db, minerId);
        if (!user) return Response.json({ ok: false, error: "not_found" }, { status: 404 });

        const updated: Record<string, unknown> = {};
        const patch: Parameters<typeof db.auth.admin.updateUserById>[1] = {};
        if (b.status) {
          patch.ban_duration = b.status === "blocked" || b.status === "ban" ? "876000h" : "none";
          updated["status"] = b.status;
        }
        if (typeof b.newEmail === "string") {
          patch.email = b.newEmail.trim().toLowerCase();
          patch.email_confirm = true;
          updated["newEmail"] = patch.email;
        }
        const meta = { ...user.user_metadata };
        if (typeof b.fullName === "string") { meta["full_name"] = b.fullName; updated["fullName"] = b.fullName; }
        if (typeof b.mobile === "string") { meta["mobile"] = b.mobile; updated["mobile"] = b.mobile; }
        patch.user_metadata = meta;

        const { error } = await db.auth.admin.updateUserById(user.id, patch);
        if (error) return Response.json({ ok: false, error: "update_failed" }, { status: 500 });
        return Response.json({ ok: true, minerId, updated });
      },
    },
  },
});
