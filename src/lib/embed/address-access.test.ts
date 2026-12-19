import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), maybeSingle: vi.fn(), linked: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from, rpc: mocks.rpc } }));
vi.mock("@/lib/account/links.server", () => ({ findLinkedCustomer: mocks.linked, defaultBankFor: vi.fn() }));
import { ADDRESS_LOOKUP_LIMITS, requireAddressSetupSession } from "./setup.server";
afterEach(() => vi.clearAllMocks());
function arrange(extra: Record<string, unknown> = {}) {
  mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) });
  mocks.maybeSingle.mockResolvedValue({ data: { id: "session-1", expires_at: new Date(Date.now() + 60000).toISOString(), api_client_id: "partner", account_ref: "customer", ...extra } });
  mocks.linked.mockResolvedValue(null);
  mocks.rpc.mockResolvedValue({ data: true, error: null });
}
describe("address lookup access", () => {
  it("accepts only a live unlinked setup session", async () => { arrange(); await expect(requireAddressSetupSession("s".repeat(43), "suggest")).resolves.toBeUndefined(); });
  it("refuses missing, expired and revoked sessions", async () => {
    await expect(requireAddressSetupSession("short", "suggest")).rejects.toThrow();
    expect(mocks.from).not.toHaveBeenCalled();
    arrange({ expires_at: new Date(Date.now() - 1000).toISOString() });
    await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
    arrange({ revoked_at: new Date().toISOString() });
    await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
  });
  it("refuses completed, verified and already-linked customers", async () => {
    arrange({ completed_at: "done" }); await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
    arrange({ verified_at: "verified" }); await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
    arrange(); mocks.linked.mockResolvedValue({ userId: "customer" }); await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
  });
  it("allows 40 typing lookups and 5 address picks per setup window, counted in the database", async () => {
    expect(ADDRESS_LOOKUP_LIMITS).toEqual({ suggest: 40, details: 5 });
    arrange(); await requireAddressSetupSession("s".repeat(43), "suggest");
    expect(mocks.rpc).toHaveBeenLastCalledWith("embed_setup_address_lookup", { _session_id: "session-1", _kind: "suggest", _max: 40 });
    await requireAddressSetupSession("s".repeat(43), "details");
    expect(mocks.rpc).toHaveBeenLastCalledWith("embed_setup_address_lookup", { _session_id: "session-1", _kind: "details", _max: 5 });
  });
  it("refuses a lookup past the limit or when the count cannot be recorded", async () => {
    arrange(); mocks.rpc.mockResolvedValue({ data: false, error: null });
    await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
    arrange(); mocks.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(requireAddressSetupSession("s".repeat(43), "details")).rejects.toThrow();
  });
  it("does not count a lookup for a session that is refused anyway", async () => {
    arrange({ verified_at: "verified" });
    await expect(requireAddressSetupSession("s".repeat(43), "suggest")).rejects.toThrow();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
