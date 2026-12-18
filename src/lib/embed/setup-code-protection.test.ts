import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  maybeSingle: vi.fn(),
  sendEmail: vi.fn(),
  findLinkedCustomer: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from, rpc: mocks.rpc },
}));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: mocks.sendEmail }));
vi.mock("@/lib/account/links.server", () => ({
  findLinkedCustomer: mocks.findLinkedCustomer,
  defaultBankFor: vi.fn(),
}));

import { confirmSetupCode, sendSetupCode } from "./setup.server";
import { MAX_CODE_ATTEMPTS_PER_EMAIL, MAX_CODES_PER_EMAIL_PER_HOUR } from "./setup-rules";

const token = "a".repeat(43);
const sessionId = "11111111-1111-4111-8111-111111111111";
const profile = {
  fullName: "Test Customer",
  email: "CUSTOMER@EXAMPLE.COM",
  addressLine1: "1 Main Street",
  city: "Austin",
  state: "tx",
  postalCode: "78701",
};

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: sessionId,
    token_hash: "hashed-token",
    api_client_id: "22222222-2222-4222-8222-222222222222",
    account_ref: "bk_test",
    wallet_address: "testwalletaddress0000000000",
    user_id: null,
    email: null,
    pending_profile: null,
    code_hash: null,
    code_expires_at: null,
    code_attempts: 0,
    codes_sent: 0,
    proof_hash: null,
    verified_at: null,
    completed_at: null,
    revoked_at: null,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function arrange(row: ReturnType<typeof session>) {
  mocks.maybeSingle.mockResolvedValue({ data: row });
  const eq = vi.fn(() => ({ maybeSingle: mocks.maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  // No update method: the old non-atomic read-then-write path would fail here.
  mocks.from.mockReturnValue({ select });
  mocks.findLinkedCustomer.mockResolvedValue(null);
}

afterEach(() => vi.clearAllMocks());

describe("R-V1 emailed setup-code protection", () => {
  it("uses the shared per-email send limit and sends nothing when it is exhausted", async () => {
    arrange(session());
    mocks.rpc.mockResolvedValue({ data: "email_limit", error: null });

    await expect(sendSetupCode(token, profile)).rejects.toThrow("wait an hour");

    expect(mocks.rpc).toHaveBeenCalledWith("embed_setup_send_code", expect.objectContaining({
      _session_id: sessionId,
      _email: "customer@example.com",
      _max_email: MAX_CODES_PER_EMAIL_PER_HOUR,
    }));
    const args = mocks.rpc.mock.calls[0]?.[1] as { _email_hash: string };
    const expectedHash = createHash("sha256").update("embed-email:customer@example.com").digest("hex");
    expect(args._email_hash).toBe(expectedHash);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("keys a sent code email by its atomic send count, not the secret code", async () => {
    arrange(session());
    mocks.maybeSingle.mockReset();
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: session() })
      .mockImplementationOnce(async () => ({
        data: session({
          codes_sent: 1,
          code_hash: (mocks.rpc.mock.calls[0]?.[1] as { _code_hash: string })._code_hash,
        }),
      }));
    mocks.rpc.mockResolvedValue({ data: "ok", error: null });
    mocks.sendEmail.mockResolvedValue({ sent: true });

    await sendSetupCode(token, profile);
    expect(mocks.sendEmail.mock.calls[0]?.[1]).toBe("customer@example.com");
    const options = mocks.sendEmail.mock.calls[0]?.[2] as { idempotencyKey: string; templateData: { code: string } };
    expect(options.idempotencyKey).toBe(`embed-code-${sessionId}-1`);
    expect(options.templateData.code).toMatch(/^\d{6}$/);
  });

  it("does not email a code that another request replaced before delivery", async () => {
    arrange(session());
    mocks.maybeSingle.mockReset();
    mocks.maybeSingle
      .mockResolvedValueOnce({ data: session() })
      .mockResolvedValueOnce({ data: session({ codes_sent: 2, code_hash: "newer-code-hash" }) });
    mocks.rpc.mockResolvedValue({ data: "ok", error: null });

    await expect(sendSetupCode(token, profile)).rejects.toThrow("newer code");
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("checks the shared per-email attempt limit before comparing a code", async () => {
    const codeHash = createHash("sha256").update(`embed-code:${sessionId}:123456`).digest("hex");
    arrange(session({
      email: "customer@example.com",
      code_hash: codeHash,
      code_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }));
    mocks.rpc.mockResolvedValue({ data: "email_limit", error: null });

    await expect(confirmSetupCode(token, "123456")).rejects.toThrow("wait 10 minutes");
    expect(mocks.rpc).toHaveBeenCalledWith("embed_setup_code_attempt", expect.objectContaining({
      _session_id: sessionId,
      _expected_code_hash: codeHash,
      _max_email: MAX_CODE_ATTEMPTS_PER_EMAIL,
    }));
  });

  it("consumes a wrong attempt through the atomic database counter", async () => {
    const codeHash = createHash("sha256").update(`embed-code:${sessionId}:123456`).digest("hex");
    arrange(session({
      email: "customer@example.com",
      code_hash: codeHash,
      code_expires_at: new Date(Date.now() + 60_000).toISOString(),
    }));
    mocks.rpc.mockResolvedValue({ data: "ok", error: null });

    await expect(confirmSetupCode(token, "000000")).rejects.toThrow("isn't right");
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith("embed_setup_code_attempt", expect.any(Object));
  });
});
