import { createHmac, timingSafeEqual } from "node:crypto";

type Ticket = { minerId?: string; email?: string; exp?: number; nonce?: string; iss?: string };
type Result = { ok: true; tokenHash: string; next: "/admin" | "/dashboard" } | { ok: false; error: string };

function secret() {
  return process.env["HME_HMAC_SECRET"] || process.env["HME_ECOSYSTEM"] || "";
}

export async function verifyTicket(token: string): Promise<Result> {
  const key = secret();
  if (!key) return { ok: false, error: "Honest Money sign-in isn't set up yet." };
  const [body, sig] = token.split(".");
  if (!body || !sig || !/^[0-9a-f]{64}$/i.test(sig)) return { ok: false, error: "That sign-in link is invalid." };
  const mac = createHmac("sha256", key).update(body).digest();
  if (!timingSafeEqual(mac, Buffer.from(sig, "hex"))) return { ok: false, error: "That sign-in link is invalid." };

  let t: Ticket;
  try {
    t = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "That sign-in link is invalid." };
  }
  if (!t.exp || t.exp * 1000 < Date.now()) return { ok: false, error: "That sign-in link expired. Please try again." };
  const email = (t.email ?? "").trim().toLowerCase();
  if (!t.nonce || !email.includes("@")) return { ok: false, error: "Your Honest Money account has no email address." };

  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { error: nonceErr } = await db.from("sso_nonces").insert({ nonce: t.nonce, member_id: t.minerId ?? null });
  if (nonceErr) return { ok: false, error: "That sign-in link was already used. Please try again." };

  // Make sure a local account exists for this member (Honest Money already gates membership).
  await db.auth.admin.createUser({ email, email_confirm: true, app_metadata: { hme_member_id: t.minerId ?? null } }).catch(() => null);
  const { data: link, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link?.properties?.hashed_token;
  if (error || !tokenHash || !link.user) return { ok: false, error: "We couldn't sign you in. Please try again." };
  if (t.minerId && link.user.app_metadata?.["hme_member_id"] !== t.minerId) {
    await db.auth.admin.updateUserById(link.user.id, { app_metadata: { ...link.user.app_metadata, hme_member_id: t.minerId } });
  }
  const { data: role } = await db.from("user_roles").select("role").eq("user_id", link.user.id).eq("role", "admin").maybeSingle();
  return { ok: true, tokenHash, next: role ? "/admin" : "/dashboard" };
}
