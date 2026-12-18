import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  findLinkedCustomer: vi.fn(),
  authenticateSignedPartner: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  // No table client: the old direct insert/update path would fail this test.
  supabaseAdmin: { rpc: mocks.rpc },
}));
vi.mock("@/lib/account/links.server", () => ({
  findLinkedCustomer: mocks.findLinkedCustomer,
  defaultBankFor: vi.fn(),
}));
vi.mock("@/lib/partner-api.server", () => ({
  authenticateSignedPartner: mocks.authenticateSignedPartner,
}));

import { createSetupSession, createWalletSetupHandler } from "./setup.server";
import { MAX_SETUP_SESSIONS_PER_DAY } from "./setup-rules";

const apiClientId = "22222222-2222-4222-8222-222222222222";
const accountRef = "bk_daily_limit_test_customer";
const walletAddress = "TQ7x9hYbGm3kLp2VwZr8NfJcDs4UaEt6Xo";

afterEach(() => vi.clearAllMocks());

describe("daily wallet setup-window limit", () => {
  it("creates a session only through the atomic database gate", async () => {
    mocks.findLinkedCustomer.mockResolvedValue(null);
    mocks.rpc.mockResolvedValue({ data: "ok", error: null });

    const result = await createSetupSession(apiClientId, accountRef, walletAddress);
    expect(mocks.rpc).toHaveBeenCalledWith("embed_setup_create_session", expect.objectContaining({
      _api_client_id: apiClientId,
      _account_ref: accountRef,
      _wallet_address: walletAddress,
      _max_daily: MAX_SETUP_SESSIONS_PER_DAY,
    }));
    expect(new URL(result.setup_url).origin).toBe("https://vector-pay.com");
    expect(new Date(result.expires_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("returns 429 and no setup address when the daily allowance is exhausted", async () => {
    mocks.findLinkedCustomer.mockResolvedValue(null);
    mocks.authenticateSignedPartner.mockResolvedValue({ id: apiClientId });
    mocks.rpc.mockResolvedValue({ data: "daily_limit", error: null });
    const handler = createWalletSetupHandler(["TEST_WALLET_SECRET"]);
    const request = new Request("https://vector-pay.com/api/public/beekeeper/setup", {
      method: "POST",
      body: JSON.stringify({ account_ref: accountRef, wallet_address: walletAddress }),
    });

    const response = await handler({ request });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(expect.objectContaining({ error: "daily_limit" }));
    expect(mocks.rpc).toHaveBeenCalledWith("embed_setup_create_session", expect.objectContaining({
      _max_daily: 10,
    }));
  });
});
