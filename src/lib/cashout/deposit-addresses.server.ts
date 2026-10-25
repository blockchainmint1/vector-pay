// Shared VectorPay deposit addresses. Only public data lives here.
// Priority per chain: CASHOUT_DEPOSIT_ADDRESSES override > HME Vault xpubs (DB) > legacy SEED secret.
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { base58check } from "@scure/base";

export type DepositChain = "txc" | "eth" | "base" | "bsc" | "tron";
export type AddressSource = "override" | "vault" | "seed";

export const XPUB_PATHS = { txc: "m/44'/696969'/0'", evm: "m/44'/60'/0'", tron: "m/44'/195'/0'" } as const;
export type XpubChain = keyof typeof XPUB_PATHS;

function evmAddress(pubCompressed: Uint8Array) {
  const uncompressed = secp256k1.Point.fromBytes(pubCompressed).toBytes(false).slice(1);
  const hex = Array.from(keccak_256(uncompressed).slice(-20), (b) => b.toString(16).padStart(2, "0")).join("");
  const hash = Array.from(keccak_256(new TextEncoder().encode(hex)), (b) => b.toString(16).padStart(2, "0")).join("");
  return "0x" + [...hex].map((c, i) => (parseInt(hash[i]!, 16) >= 8 ? c.toUpperCase() : c)).join("");
}
const txcAddress = (pub: Uint8Array) => base58check(sha256).encode(Uint8Array.of(0x42, ...ripemd160(sha256(pub))));
function tronAddress(pub: Uint8Array) {
  const hex = "41" + evmAddress(pub).slice(2);
  return base58check(sha256).encode(Uint8Array.from(hex.match(/../g)!.map((b) => parseInt(b, 16))));
}

/** First receiving address (0/0) under an account-level xpub. */
export function addressFromXpub(chain: XpubChain, xpub: string): string {
  const acct = HDKey.fromExtendedKey(xpub.trim());
  if (acct.privateKey) throw new Error("That is a private key — only public xpubs are accepted.");
  if (acct.depth !== 3) throw new Error(`The ${chain.toUpperCase()} key isn't an account-level xpub.`);
  const pub = acct.deriveChild(0).deriveChild(0).publicKey!;
  return chain === "txc" ? txcAddress(pub) : chain === "evm" ? evmAddress(pub) : tronAddress(pub);
}

export type ParsedPairing = { fingerprint: string | null; keys: { chain: XpubChain; xpub: string; path: string; address: string }[] };

/** Parse an HME Vault watch-only pairing (JSON, hmvault: 1). Public keys only. */
export function parsePairing(text: string): ParsedPairing {
  let p: Record<string, any>;
  try {
    p = JSON.parse(text.trim());
  } catch {
    throw new Error("That isn't an HME Vault pairing code.");
  }
  if (p?.["hmvault"] !== 1) throw new Error("That isn't an HME Vault pairing code.");
  if (/xprv|tprv|"words"|mnemonic|private/i.test(text)) throw new Error("This contains private data — never paste it here.");
  const raw: Record<XpubChain, unknown> = { txc: p["txc"]?.["44"], evm: p["evm"]?.["xpub"], tron: p["tron"]?.["44"] };
  const keys: ParsedPairing["keys"] = [];
  for (const chain of Object.keys(raw) as XpubChain[]) {
    const x = raw[chain];
    if (typeof x !== "string" || !x) continue;
    keys.push({ chain, xpub: x.trim(), path: XPUB_PATHS[chain], address: addressFromXpub(chain, x) });
  }
  if (!keys.length) throw new Error("No TEXITcoin, EVM or TRON keys found in that pairing.");
  const evm = keys.find((k) => k.chain === "evm");
  if (evm && typeof p["evm"]?.["address"] === "string" && p["evm"]["address"].toLowerCase() !== evm.address.toLowerCase())
    throw new Error("The pairing's EVM address doesn't match its key. Re-export from HME Vault.");
  return { fingerprint: typeof p["fp"] === "string" ? p["fp"] : null, keys };
}

/** Expand per-key addresses to the chains we accept deposits on. */
export function chainAddresses(byKey: Partial<Record<XpubChain, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  if (byKey.txc) out["txc"] = byKey.txc;
  if (byKey.evm) Object.assign(out, { eth: byKey.evm, base: byKey.evm, bsc: byKey.evm });
  if (byKey.tron) out["tron"] = byKey.tron;
  return out;
}

let seedCache: Record<string, string> | null = null;
function fromSeed(): Record<string, string> {
  if (seedCache) return seedCache;
  const mnemonic = (process.env["SEED"] ?? "").trim().toLowerCase().split(/\s+/).join(" ");
  if (!mnemonic || !validateMnemonic(mnemonic, wordlist)) return {};
  const root = HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic));
  const pub = (path: string) => root.derive(path).publicKey!;
  seedCache = chainAddresses({
    txc: txcAddress(pub(`${XPUB_PATHS.txc}/0/0`)),
    evm: evmAddress(pub(`${XPUB_PATHS.evm}/0/0`)),
    tron: tronAddress(pub(`${XPUB_PATHS.tron}/0/0`)),
  });
  return seedCache;
}

function overrides(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const parsed = JSON.parse(process.env["CASHOUT_DEPOSIT_ADDRESSES"] ?? "{}") as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string" && v.trim()) out[k.toLowerCase()] = v.trim();
  } catch {
    /* ignore */
  }
  return out;
}

async function fromVault(): Promise<Record<string, string>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("treasury_xpubs").select("chain, xpub");
  const byKey: Partial<Record<XpubChain, string>> = {};
  for (const r of data ?? []) {
    try {
      byKey[r.chain as XpubChain] = addressFromXpub(r.chain as XpubChain, r.xpub);
    } catch {
      /* skip a damaged row */
    }
  }
  return chainAddresses(byKey);
}

export async function depositAddressesWithSource(): Promise<Record<string, { address: string; source: AddressSource }>> {
  const out: Record<string, { address: string; source: AddressSource }> = {};
  const layers: [AddressSource, Record<string, string>][] = [["seed", fromSeed()], ["vault", await fromVault()], ["override", overrides()]];
  for (const [source, m] of layers) for (const [k, address] of Object.entries(m)) out[k] = { address, source };
  return out;
}

export async function allDepositAddresses(): Promise<Record<string, string>> {
  return Object.fromEntries(Object.entries(await depositAddressesWithSource()).map(([k, v]) => [k, v.address]));
}

export function seedConfigured(): boolean {
  return Object.keys(fromSeed()).length > 0;
}
