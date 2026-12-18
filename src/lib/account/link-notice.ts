// What the "a wallet was linked to your account" security email may say.
// Never the full customer ID, the wallet address or any bank digits.

export interface WalletLinkedNotice {
  partner: string;
  idEnding: string;
  linkedAt: string;
  hasBank: boolean;
  manageUrl: string;
  supportEmail: string;
}

export const SUPPORT_EMAIL = "support@vector-pay.com";

/** Last four characters only, and only when that hides most of the ID. */
export function idEnding(accountRef: string): string {
  const ref = accountRef.trim();
  return ref.length >= 8 ? ref.slice(-4) : "";
}

export function walletLinkedNotice(input: {
  partnerName: string | null;
  accountRef: string;
  linkedAt: string;
  hasBank: boolean;
  siteUrl: string;
}): WalletLinkedNotice {
  const when = new Date(input.linkedAt);
  const linkedAt = Number.isNaN(when.getTime())
    ? "just now"
    : `${when.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "long", timeStyle: "short" })} UTC`;
  return {
    partner: (input.partnerName ?? "").trim() || "A wallet",
    idEnding: idEnding(input.accountRef),
    linkedAt,
    hasBank: input.hasBank,
    manageUrl: `${input.siteUrl.replace(/\/$/, "")}/dashboard?tab=wallets`,
    supportEmail: SUPPORT_EMAIL,
  };
}
