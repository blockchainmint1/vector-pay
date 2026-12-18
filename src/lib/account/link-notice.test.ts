import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), getUserById: vi.fn(), sendEmail: vi.fn(), bankIs: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from, auth: { admin: { getUserById: mocks.getUserById } } },
}));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: mocks.sendEmail }));

import { idEnding, walletLinkedNotice } from "./link-notice";
import { notifyWalletLinked } from "./link-notice.server";

const accountRef = "bk_private_customer_id_9f2c";
const link = {
  id: "33333333-3333-4333-8333-333333333333",
  user_id: "44444444-4444-4444-8444-444444444444",
  api_client_id: "22222222-2222-4222-8222-222222222222",
  account_ref: accountRef,
  linked_at: "2026-12-18T23:30:00.000Z",
};

function arrange(bankCount: number) {
  mocks.bankIs.mockResolvedValue({ count: bankCount });
  mocks.from.mockImplementation((table: string) => {
    if (table === "customer_banks") return { select: () => ({ eq: () => ({ is: mocks.bankIs }) }) };
    const data = table === "wallet_links" ? link : table === "api_clients" ? { name: "BeeKeeper" } : { email: "profile@example.com" };
    return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data }) }) }) };
  });
  mocks.getUserById.mockResolvedValue({ data: { user: { email: "owner@example.com" } } });
}

afterEach(() => vi.clearAllMocks());

describe("wallet-linked security notice", () => {
  it("shows only the last four characters of the customer ID", () => {
    const n = walletLinkedNotice({ partnerName: "BeeKeeper", accountRef, linkedAt: link.linked_at, hasBank: true, siteUrl: "https://vector-pay.com/" });
    expect(n.idEnding).toBe("9f2c");
    expect(JSON.stringify(n)).not.toContain(accountRef);
    expect(n.manageUrl).toBe("https://vector-pay.com/dashboard?tab=wallets");
    expect(n.linkedAt).toContain("December 18, 2026");
  });

  it("shows nothing of a customer ID too short to hide", () => {
    expect(idEnding("abc1234")).toBe("");
  });

  it("goes to the account's own email, keyed on the link, with no ID, wallet address or bank digits", async () => {
    arrange(1);
    mocks.sendEmail.mockResolvedValue({ sent: true });

    expect(await notifyWalletLinked(link.id)).toBe(true);
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    const [template, to, options] = mocks.sendEmail.mock.calls[0] as [string, string, { templateData: Record<string, unknown>; idempotencyKey: string }];
    expect(template).toBe("wallet-linked");
    expect(to).toBe("owner@example.com");
    expect(options.idempotencyKey).toBe(`wallet-linked:${link.id}`);
    expect(Object.keys(options.templateData).sort()).toEqual(["hasBank", "idEnding", "linkedAt", "manageUrl", "partner", "supportEmail"]);
    expect(options.templateData["hasBank"]).toBe(true);
    expect(mocks.bankIs).toHaveBeenCalledWith("revoked_at", null);
    expect(JSON.stringify(options.templateData)).not.toContain(accountRef);
  });

  it("reports no payout bank when every bank has been removed", async () => {
    arrange(0);
    mocks.sendEmail.mockResolvedValue({ sent: true });

    expect(await notifyWalletLinked(link.id)).toBe(true);
    expect(mocks.bankIs).toHaveBeenCalledWith("revoked_at", null);
    const options = mocks.sendEmail.mock.calls[0]?.[2] as { templateData: { hasBank: boolean } };
    expect(options.templateData.hasBank).toBe(false);
  });

  it("does not fail the link when the email cannot be sent", async () => {
    arrange(0);
    mocks.sendEmail.mockRejectedValue(new Error("SES unavailable"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(notifyWalletLinked(link.id)).resolves.toBe(false);
    quiet.mockRestore();
  });
});
