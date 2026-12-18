import { describe, expect, it } from "vitest";
import { cleanAccountRef, cleanWalletAddress, nextStep, proofCountsFor, setupUrl } from "./setup-rules";

describe("which screen the in-wallet setup form shows", () => {
  it("an expired or unknown session shows nothing useful", () => {
    expect(nextStep({ live: false, linked: true, hasBank: true, proofOk: true })).toBe("expired");
  });
  it("a linked account with a bank still proves its email before seeing all set", () => {
    expect(nextStep({ live: true, linked: true, hasBank: true, proofOk: false })).toBe("identify");
    expect(nextStep({ live: true, linked: true, hasBank: true, proofOk: true })).toBe("done");
  });
  it("linked without a bank still needs the emailed code before the bank step", () => {
    expect(nextStep({ live: true, linked: true, hasBank: false, proofOk: false })).toBe("identify");
    expect(nextStep({ live: true, linked: true, hasBank: false, proofOk: true })).toBe("bank");
  });
  it("a new wallet starts with details and the emailed code", () => {
    expect(nextStep({ live: true, linked: false, hasBank: false, proofOk: false })).toBe("identify");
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

describe("proof belongs to one account", () => {
  it("counts for the account that confirmed the code", () => {
    expect(proofCountsFor(true, "user-x", "user-x")).toBe(true);
  });
  it("does not count once the wallet ID is linked to a different account", () => {
    expect(proofCountsFor(true, "user-x", "user-y")).toBe(false);
  });
  it("does not count without a valid proof", () => {
    expect(proofCountsFor(false, "user-x", "user-x")).toBe(false);
    expect(proofCountsFor(true, null, "user-x")).toBe(false);
  });
});
