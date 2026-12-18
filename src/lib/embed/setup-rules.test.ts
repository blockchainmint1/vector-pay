import { describe, expect, it } from "vitest";
import { cleanAccountRef, cleanWalletAddress, nextStep, setupUrl, setupWalletFor } from "./setup-rules";

describe("which screen the in-wallet setup form shows", () => {
  it("an expired or unknown session shows nothing useful", () => {
    expect(nextStep({ live: false, linked: true, hasBank: true, proofOk: true })).toBe("expired");
  });
  it("a wallet ID linked to an account with a bank is all set", () => {
    expect(nextStep({ live: true, linked: true, hasBank: true, proofOk: false })).toBe("done");
  });
  it("linked without a bank still needs the emailed code before the bank step", () => {
    expect(nextStep({ live: true, linked: true, hasBank: false, proofOk: false })).toBe("identify");
    expect(nextStep({ live: true, linked: true, hasBank: false, proofOk: true })).toBe("bank");
  });
  it("a new wallet starts with details and the emailed code", () => {
    expect(nextStep({ live: true, linked: false, hasBank: false, proofOk: false })).toBe("identify");
  });
});

describe("setup_wallet reported to BeeKeeper", () => {
  it("is the session's wallet for a brand-new link", () => {
    expect(setupWalletFor(null, "TNew")).toBe("TNew");
  });
  it("is never replaced by a later session from another wallet", () => {
    expect(setupWalletFor("TOwner", "TSomeoneElse")).toBe("TOwner");
  });
});

describe("what the setup endpoint accepts and returns", () => {
  it("accepts a plain wallet address and refuses anything else", () => {
    expect(cleanWalletAddress("TQ7x9hYbGm3kLp2VwZr8NfJcDs4UaEt6Xo")).toBe("TQ7x9hYbGm3kLp2VwZr8NfJcDs4UaEt6Xo");
    expect(cleanWalletAddress("short")).toBeNull();
    expect(cleanWalletAddress("T<script>alert(1)</script>aaaaaaaaaaaa")).toBeNull();
    expect(cleanWalletAddress(42)).toBeNull();
  });
  it("needs a customer ID", () => {
    expect(cleanAccountRef(`bk_${"a".repeat(40)}`)).toBe(`bk_${"a".repeat(40)}`);
    expect(cleanAccountRef("")).toBeNull();
    expect(cleanAccountRef("has space in it")).toBeNull();
  });
  it("always points at the one page BeeKeeper will frame", () => {
    const url = new URL(setupUrl("abc-DEF_123"));
    expect(url.origin).toBe("https://vector-pay.com");
    expect(url.pathname).toBe("/embed/setup");
    expect(url.searchParams.get("session")).toBe("abc-DEF_123");
    expect(url.hash).toBe("");
  });
});
