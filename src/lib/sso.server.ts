import { createHmac, timingSafeEqual } from "node:crypto";

type Ticket = { iss?: string; site?: string; minerId?: string; email?: string; exp?: number; nonce?: string; redirect?: string };
type Result = { ok: true; tokenHash: string; next: string } | { ok: false; error: string };

/** Our stable site code at Honest Money (Admin → Ecosystem → SSO sites). */
export const HME_SITE_CODE = "vectorpay";

export function hmeSecret() {
  // Per-site key (HME_ECOSYSTEM) is the current standard; HME_HMAC_SECRET is the legacy shared key.
  return process.env["HME_ECOSYSTEM"] || process.env["HME_HMAC_SECRET"] || "";
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

/** Finds the local user tied to a permanent Honest Money member ID. */
export async function findUserByMinerId(db: Admin, minerId: string) {
  for (let page = 1; page <= 50; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
    const hit = data?.users.find((u) => u.app_metadata?.["hme_member_id"] === minerId);
    if (hit) return hit;
    if (!data || data.users.length < 200) return null;
  }
  return null;
}

/** Hub event (signup | service_used | purchase). Server-only, never blocks sign-in. */
export async function sendHubEvent(body: Record<string, unknown>) {
  const key = hmeSecret();
  if (!key) return;
  await fetch("https://honest.money/api/public/hub/events", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-hme-site": HME_SITE_CODE },
    body: JSON.stringify({ service: HME_SITE_CODE, ...body }),
  }).catch(() => null);
}

function safeRedirect(r: string | undefined) {
  return r && /^\/(dashboard|admin|account)(\/|$|\?)/.test(r) ? r : null;
}

export async function verifyTicket(token: string, ref?: string): Promise<Result> {
  const key = hmeSecret();
  if (!key) return { ok: false, error: "Honest Money sign-in isn't set up yet." };
  const [body, sig] = token.split(".");
  if (!body || !sig || !/^[0-9a-f]{64}$/i.test(sig)) return { ok: false, error: "That sign-in link is invalid." };
  const mac = createHmac("sha256", key).update(body).digest("hex");
  if (!safeEqual(mac, sig.toLowerCase())) return { ok: false, error: "That sign-in link is invalid." };

  let t: Ticket;
  try {
    t = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "That sign-in link is invalid." };
  }
  if (t.iss !== "honest.money")
    return { ok: false, error: "That sign-in link isn't meant for this site." };
  // The per-site key already binds the ticket to us (Honest Money signs with our
  // key only for our site), so a site-code mismatch means their entry uses a
  // different code than HME_SITE_CODE. Accept it, but tell ops the real code.
  if (t.site !== HME_SITE_CODE) {
    const { sendOpsAlert } = await import("./alerts/telegram.server");
    await sendOpsAlert(
      `⚠️ SSO site-code mismatch: ticket says <code>${t.site ?? "(none)"}</code>, we expect <code>${HME_SITE_CODE}</code>. Update HME_SITE_CODE to match.`,
    ).catch(() => null);
  }
  if (!t.exp || t.exp * 1000 < Date.now()) return { ok: false, error: "That sign-in link expired. Please try again." };
  const email = (t.email ?? "").trim().toLowerCase();
  if (!t.nonce || !email.includes("@")) return { ok: false, error: "Your Honest Money account has no email address." };

  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { error: nonceErr } = await db.from("sso_nonces").insert({ nonce: t.nonce, member_id: t.minerId ?? null });
  if (nonceErr) return { ok: false, error: "That sign-in link was already used. Please try again." };

  // Member ID is permanent; email can change. Match by ID first, then email.
  let user = t.minerId ? await findUserByMinerId(db, t.minerId) : null;
  let isNew = false;
  if (user?.banned_until && new Date(user.banned_until) > new Date()) {
    return { ok: false, error: "This account is not active. Contact support@honest.money." };
  }
  if (user && user.email?.toLowerCase() !== email) {
    await db.auth.admin.updateUserById(user.id, { email, email_confirm: true });
  }
  if (!user) {
    const { data: created } = await db.auth.admin
      .createUser({ email, email_confirm: true, app_metadata: { hme_member_id: t.minerId ?? null } })
      .catch(() => ({ data: null }));
    if (created?.user) { user = created.user; isNew = true; }
  }

  const { data: link, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link?.properties?.hashed_token;
  if (error || !tokenHash || !link.user) return { ok: false, error: "We couldn't sign you in. Please try again." };
  if (t.minerId && link.user.app_metadata?.["hme_member_id"] !== t.minerId) {
    await db.auth.admin.updateUserById(link.user.id, { app_metadata: { ...link.user.app_metadata, hme_member_id: t.minerId } });
  }

  await sendHubEvent({
    event: isNew ? "signup" : "service_used",
    ...(t.minerId ? { member_id: t.minerId } : { email }),
    ...(ref ? { ref } : {}),
  });

  const { data: role } = await db.from("user_roles").select("role").eq("user_id", link.user.id).eq("role", "admin").maybeSingle();
  return { ok: true, tokenHash, next: safeRedirect(t.redirect) ?? (role ? "/admin" : "/dashboard") };
}
