// Security notice: tell the account owner whenever a NEW wallet link is made,
// from the in-wallet setup form or a dashboard code. Sent after the link row
// exists, to the account's own email, never to an address the wallet supplied.
import { walletLinkedNotice } from "./link-notice";

/** Never throws: a failed email must not undo or block the link. */
export async function notifyWalletLinked(linkId: string): Promise<boolean> {
  try {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: link } = await db
      .from("wallet_links")
      .select("id, user_id, api_client_id, account_ref, linked_at")
      .eq("id", linkId)
      .maybeSingle();
    if (!link) return false;

    const { data: account } = await db.auth.admin.getUserById(link.user_id);
    let to = account?.user?.email ?? null;
    if (!to) {
      const { data: profile } = await db.from("customer_profiles").select("email").eq("user_id", link.user_id).maybeSingle();
      to = profile?.email ?? null;
    }
    if (!to) {
      console.error("wallet-linked notice: no email on the account", link.id);
      return false;
    }

    const { data: client } = await db.from("api_clients").select("name").eq("id", link.api_client_id).maybeSingle();
    const { count } = await db
      .from("customer_banks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", link.user_id)
      .is("revoked_at", null);

    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    await sendTemplateEmail("wallet-linked", to, {
      templateData: walletLinkedNotice({
        partnerName: client?.name ?? null,
        accountRef: link.account_ref,
        linkedAt: link.linked_at,
        hasBank: (count ?? 0) > 0,
        siteUrl: process.env["SITE_URL"] ?? "https://vector-pay.com",
      }),
      idempotencyKey: `wallet-linked:${link.id}`,
    });
    return true;
  } catch (e) {
    console.error("wallet-linked notice failed", linkId, e instanceof Error ? e.message : "unknown error");
    return false;
  }
}
