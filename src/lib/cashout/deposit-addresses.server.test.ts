import { describe, expect, it, vi } from "vitest";
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync } from "@scure/bip39";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ select: async () => ({ data: [] }) }) },
}));

const WORDS = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

// Same shape HME Vault's pairingPayload() produces.
function vaultPairing() {
  const root = HDKey.fromMasterSeed(mnemonicToSeedSync(WORDS));
  return JSON.stringify({
    hmvault: 1,
    fp: root.fingerprint.toString(16).padStart(8, "0"),
    txc: { "44": root.derive("m/44'/696969'/0'").publicExtendedKey },
    tron: { "44": root.derive("m/44'/195'/0'").publicExtendedKey },
    evm: { xpub: root.derive("m/44'/60'/0'").publicExtendedKey },
  });
}

describe("HME Vault xpub deposit addresses", () => {
  it("gives exactly the same addresses as the old SEED derivation", async () => {
    process.env["SEED"] = WORDS;
    const m = await import("./deposit-addresses.server");
    const fromSeed = await m.allDepositAddresses();
    const parsed = m.parsePairing(vaultPairing());
    const fromVault = m.chainAddresses(Object.fromEntries(parsed.keys.map((k) => [k.chain, k.address])));
    expect(fromVault).toEqual(fromSeed);
    expect(fromVault["eth"]).toBe("0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
  });

  it("refuses private keys", async () => {
    const m = await import("./deposit-addresses.server");
    const xprv = HDKey.fromMasterSeed(mnemonicToSeedSync(WORDS)).derive("m/44'/60'/0'").privateExtendedKey;
    expect(() => m.parsePairing(JSON.stringify({ hmvault: 1, evm: { xpub: xprv } }))).toThrow();
  });
});
