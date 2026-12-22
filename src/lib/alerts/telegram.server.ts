// Server-only: Telegram alerts to the ops team. Never throws.
const GATEWAY_URL = "https://connector-gateway.lovable.dev/telegram";

const esc = (s: unknown) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

export async function sendOpsAlert(html: string) {
  const lovable = process.env["LOVABLE_API_KEY"];
  const tg = process.env["TELEGRAM_API_KEY"];
  const chats = (process.env["TELEGRAM_ALERT_CHAT_ID"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // The bot's own token (from BotFather). When set, Telegram is called directly, with no gateway in between.
  // A real token (digits, a colon, then a long string) saved under the old name TELEGRAM_API_KEY counts too.
  const botToken = process.env["TELEGRAM_BOT_TOKEN"] || (/^\d+:[\w-]{30,}$/.test(tg ?? "") ? tg : undefined);
  if ((!botToken && (!lovable || !tg)) || !chats.length) {
    console.warn("[telegram] alert skipped: missing key or TELEGRAM_ALERT_CHAT_ID");
    return;
  }
  for (const chat_id of chats) {
    try {
      const res = await fetch(botToken ? `https://api.telegram.org/bot${botToken}/sendMessage` : `${GATEWAY_URL}/sendMessage`, {
        method: "POST",
        headers: botToken
          ? { "Content-Type": "application/json" }
          : { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": tg!, "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
      });
      if (!res.ok) console.error(`[telegram] send failed [${res.status}]: ${await res.text()}`);
    } catch (e) {
      console.error("[telegram] send error", e);
    }
  }
}

export async function alertNewOrder(o: {
  direction?: string | null;
  reference?: string | null; source?: string | null; name?: string | null; email?: string | null;
  asset?: string | null; assetAmount?: number | string | null; chain?: string | null; usd?: number | string | null; fee?: number | string | null;
  note?: string | null;
}) {
  const site = (process.env["SITE_URL"] ?? "https://vector-pay.com").replace(/\/$/, "");
  const fee = Number(o.fee ?? 0);
  const usd = Number(o.usd ?? 0);
  const cashout = o.direction === "cashout";
  await sendOpsAlert(
    [
      cashout ? `💸 <b>New cash-out request</b>` : `🛒 <b>New top-up order</b>`,
      `Ref: <code>${esc(o.reference)}</code> (${esc(o.source)})`,
      `Customer: ${esc(o.name)} ${o.email ? `&lt;${esc(o.email)}&gt;` : ""}`,
      cashout
        ? `Sends: ${esc(o.assetAmount)} ${esc(o.asset)} on ${esc(String(o.chain ?? "").toUpperCase())}`
        : `Buys: ${esc(o.assetAmount)} ${esc(o.asset)} on ${esc(String(o.chain ?? "").toUpperCase())}`,
      cashout
        ? `Payout due: $${(usd - fee).toFixed(2)} (fee $${fee.toFixed(2)})`
        : `Debit: $${usd.toFixed(2)} (fee $${fee.toFixed(2)})`,
      ...(o.note ? [`⚠️ ${esc(o.note)}`] : []),
      `<a href="${site}/admin">Open admin</a>`,
    ].join("\n"),
  );
}
