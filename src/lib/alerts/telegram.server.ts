// Server-only: Telegram alerts to the ops team. Never throws.
const GATEWAY_URL = "https://connector-gateway.lovable.dev/telegram";

const esc = (s: unknown) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

export async function sendOpsAlert(html: string) {
  const lovable = process.env["LOVABLE_API_KEY"];
  const tg = process.env["TELEGRAM_API_KEY"];
  const chats = (process.env["TELEGRAM_ALERT_CHAT_ID"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!lovable || !tg || !chats.length) {
    console.warn("[telegram] alert skipped: missing key or TELEGRAM_ALERT_CHAT_ID");
    return;
  }
  for (const chat_id of chats) {
    try {
      const res = await fetch(`${GATEWAY_URL}/sendMessage`, {
        method: "POST",
        headers: { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": tg, "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
      });
      if (!res.ok) console.error(`[telegram] send failed [${res.status}]: ${await res.text()}`);
    } catch (e) {
      console.error("[telegram] send error", e);
    }
  }
}

export async function alertNewCashout(o: {
  reference?: string | null; source?: string | null; name?: string | null; email?: string | null;
  asset?: string | null; assetAmount?: number | string | null; chain?: string | null; usd?: number | string | null; fee?: number | string | null;
}) {
  const site = (process.env["SITE_URL"] ?? "https://vector-pay.com").replace(/\/$/, "");
  const payout = Number(o.usd ?? 0) - Number(o.fee ?? 0);
  await sendOpsAlert(
    [
      `💸 <b>New cash-out request</b>`,
      `Ref: <code>${esc(o.reference)}</code> (${esc(o.source)})`,
      `Customer: ${esc(o.name)} ${o.email ? `&lt;${esc(o.email)}&gt;` : ""}`,
      `Sends: ${esc(o.assetAmount)} ${esc(o.asset)} on ${esc(String(o.chain ?? "").toUpperCase())}`,
      `Payout due: $${payout.toFixed(2)} (fee $${Number(o.fee ?? 0).toFixed(2)})`,
      `<a href="${site}/admin">Open admin</a>`,
    ].join("\n"),
  );
}
