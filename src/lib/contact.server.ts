export type ContactRecord = {
  formType: string;
  subject: string;
  name: string;
  email: string;
  businessName?: string;
  phone?: string;
  message?: string;
  extra: Record<string, string>;
};

const RECIPIENT = "tim@blockchainmint.com";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildEmailHtml(record: ContactRecord) {
  const rows: Array<[string, string]> = [
    ["Form", record.formType],
    ["Name", record.name],
    ["Email", record.email],
  ];
  if (record.businessName) rows.push(["Business name", record.businessName]);
  if (record.phone) rows.push(["Phone", record.phone]);
  for (const [key, value] of Object.entries(record.extra)) {
    if (value) rows.push([key, value]);
  }
  if (record.message) rows.push(["Message", record.message]);

  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;font-weight:600;vertical-align:top">${escapeHtml(
          label,
        )}</td><td style="padding:6px 0">${escapeHtml(value).replace(/\n/g, "<br/>")}</td></tr>`,
    )
    .join("");

  return `<div style="font-family:system-ui,sans-serif;color:#22303f"><h2 style="margin:0 0 16px">${escapeHtml(
    record.subject,
  )}</h2><table style="border-collapse:collapse;font-size:14px">${body}</table></div>`;
}

export async function sendContactEmail(record: ContactRecord) {
  try {
    const { sendSesEmail } = await import('./email-templates/ses.server');
    await sendSesEmail({
      to: RECIPIENT,
      replyTo: record.email,
      subject: record.subject,
      html: buildEmailHtml(record),
    });
  } catch (error) {
    console.error('Contact email delivery failed', error instanceof Error ? error.message : 'Unknown error');
    return { sent: false as const, reason: "delivery_failed" };
  }

  return { sent: true as const };
}
