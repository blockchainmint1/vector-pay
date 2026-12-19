import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), maybeSingle: vi.fn(), linked: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/account/links.server", () => ({ findLinkedCustomer: mocks.linked, defaultBankFor: vi.fn() }));
import { requireAddressSetupSession } from "./setup.server";
afterEach(() => vi.clearAllMocks());
function arrange(extra: Record<string, unknown> = {}) {
  mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) });
  mocks.maybeSingle.mockResolvedValue({ data: { expires_at: new Date(Date.now() + 60000).toISOString(), api_client_id: "partner", account_ref: "customer", ...extra } });
  mocks.linked.mockResolvedValue(null);
}
describe("address lookup access", () => {
  it("accepts only a live unlinked setup session", async () => { arrange(); await expect(requireAddressSetupSession("s".repeat(43))).resolves.toBeUndefined(); });
  it("refuses missing, expired and revoked sessions", async () => {
    await expect(requireAddressSetupSession("short")).rejects.toThrow();
    expect(mocks.from).not.toHaveBeenCalled();
    arrange({ expires_at: new Date(Date.now() - 1000).toISOString() });
    await expect(requireAddressSetupSession("s".repeat(43))).rejects.toThrow();
    arrange({ revoked_at: new Date().toISOString() });
    await expect(requireAddressSetupSession("s".repeat(43))).rejects.toThrow();
  });
  it("refuses completed, verified and already-linked customers", async () => {
    arrange({ completed_at: "done" }); await expect(requireAddressSetupSession("s".repeat(43))).rejects.toThrow();
    arrange({ verified_at: "verified" }); await expect(requireAddressSetupSession("s".repeat(43))).rejects.toThrow();
    arrange(); mocks.linked.mockResolvedValue({ userId: "customer" }); await expect(requireAddressSetupSession("s".repeat(43))).rejects.toThrow();
  });
});