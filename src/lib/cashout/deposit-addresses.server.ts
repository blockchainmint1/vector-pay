// Shared VectorPay deposit addresses, derived from the SEED secret (BIP-39).
// Only public addresses ever leave this module — never keys or the seed.
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { base58check } from "@scure/base";

export type DepositChain = "txc" | "eth" | "base" | "bsc" | "tron";

let cache: Record<string, string> | null = null;

function evmAddress(pubCompressed: Uint8Array) {
  const uncompressed = secp256k1.Point.fromBytes(pubCompressed).toBytes(false).slice(1);
  const hex = Array.from(keccak_256(uncompressed).slice(-20), (b) => b.toString(16).padStart(2, "0")).join("");
  // EIP-55 checksum
  const hash = Array.from(keccak_256(new TextEncoder().encode(hex)), (b) => b.toString(16).padStart(2, "0")).join("");
  return "0x" + [...hex].map((c, i) => (parseInt(hash[i]!, 16) >= 8 ? c.toUpperCase() : c)).join("");
}

function derive(): Record<string, string> {
  if (cache) return cache;
  const mnemonic = (process.env["SEED"] ?? "").trim().toLowerCase().split(/\s+/).join(" ");
  if (!mnemonic || !validateMnemonic(mnemonic, wordlist)) return {};
  const root = HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic));
  const pub = (path: string) => root.derive(path).publicKey!;

  const txcPub = pub("m/44'/696969'/0'/0/0");
  const txc = base58check(sha256).encode(Uint8Array.of(0x42, ...ripemd160(sha256(txcPub))));
  const evm = evmAddress(pub("m/44'/60'/0'/0/0"));
  const tronEvm = evmAddress(pub("m/44'/195'/0'/0/0")).slice(2);
  const tronBytes = Uint8Array.from(("41" + tronEvm).match(/../g)!.map((b) => parseInt(b, 16)));
  const tron = base58check(sha256).encode(tronBytes);

  cache = { txc, eth: evm, base: evm, bsc: evm, tron };
  return cache;
}

/** Explicit CASHOUT_DEPOSIT_ADDRESSES overrides; otherwise addresses derived from SEED. */
export function allDepositAddresses(): Record<string, string> {
  const out: Record<string, string> = { ...derive() };
  try {
    const parsed = JSON.parse(process.env["CASHOUT_DEPOSIT_ADDRESSES"] ?? "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string" && v.trim()) out[k.toLowerCase()] = v.trim();
  } catch {
    /* ignore */
  }
  return out;
}
