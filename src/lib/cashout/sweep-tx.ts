// TSD sweep transaction: built and signed in the customer's browser, re-checked
// on the server before broadcast. Pure and browser-safe — no secrets, no I/O.
// The recovery phrase never leaves the browser; only the signed transaction and
// a signed ownership proof are sent to VectorPay.
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { base58check, base64, hex } from "@scure/base";
import { Script, Transaction } from "@scure/btc-signer";

export const TSD_PROPERTY_ID = 39;
/** Beekeeper / HME TEXITcoin main receiving address. */
export const TXC_MAIN_PATH = "m/44'/696969'/0'/0/0";
/** Omni "reference" output to our deposit address (standard dust). */
export const REFERENCE_SATS = 5460;
export const DUST_SATS = 5460;
/** Refuse anything paying more than 0.001 TXC in network fees. */
export const MAX_NETWORK_FEE_SATS = 100_000;
const TXC_P2PKH = 0x42;
const TX_OPTS = { allowUnknownOutputs: true, allowLegacyWitnessUtxo: true, disableScriptCheck: true } as const;

export type SweepUtxo = { txid: string; vout: number; script: string; sats: number };

const b58 = base58check(sha256);
const hash160 = (b: Uint8Array) => ripemd160(sha256(b));

export function normalizeMnemonic(words: string) {
  return words.trim().toLowerCase().split(/\s+/).join(" ");
}

export function isValidMnemonic(words: string) {
  return validateMnemonic(normalizeMnemonic(words), wordlist);
}

/** Derives the main TEXITcoin key + address. Caller must drop the result when done. */
export function deriveTxcKey(words: string): { address: string; privateKey: Uint8Array; publicKey: Uint8Array } {
  const m = normalizeMnemonic(words);
  if (!validateMnemonic(m, wordlist)) throw new Error("Those words aren't a valid recovery phrase.");
  const node = HDKey.fromMasterSeed(mnemonicToSeedSync(m)).derive(TXC_MAIN_PATH);
  if (!node.privateKey || !node.publicKey) throw new Error("Couldn't open that recovery phrase.");
  return { address: txcAddress(node.publicKey), privateKey: node.privateKey, publicKey: node.publicKey };
}

export function txcAddress(pub: Uint8Array) {
  return b58.encode(Uint8Array.of(TXC_P2PKH, ...hash160(pub)));
}

/** P2PKH output script for a TEXITcoin "T…" address; throws for anything else. */
export function p2pkhScript(address: string): Uint8Array {
  const payload = b58.decode(address.trim());
  if (payload.length !== 21 || payload[0] !== TXC_P2PKH) throw new Error("Not a TEXITcoin address.");
  return Uint8Array.of(0x76, 0xa9, 0x14, ...payload.slice(1), 0x88, 0xac);
}

/** "8.25" → 825000000n (TSD is divisible, 8 decimals). */
export function tsdUnits(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(amount.trim());
  if (!m) throw new Error("Bad TSD amount");
  return BigInt(m[1]!) * 100_000_000n + BigInt((m[2] ?? "").padEnd(8, "0") || "0");
}

/** OP_RETURN data: "omni" + Omni simple send (type 0, version 0) of TSD. */
export function omniSimpleSendData(units: bigint): Uint8Array {
  const out = new Uint8Array(20);
  out.set([0x6f, 0x6d, 0x6e, 0x69], 0); // "omni"
  const v = new DataView(out.buffer);
  v.setUint16(4, 0); // version
  v.setUint16(6, 0); // type: simple send
  v.setUint32(8, TSD_PROPERTY_ID);
  v.setBigUint64(12, units);
  return out;
}

const opReturn = (data: Uint8Array) => Script.encode(["RETURN", data]);
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

export function estimateSize(inputs: number, outputs: number) {
  return 10 + 148 * inputs + 34 * outputs + 31; // + OP_RETURN output
}

/** Unsigned sweep: all TXC inputs → [change to sender], OP_RETURN, reference to our deposit (last). */
export function buildSweepTx(p: { utxos: SweepUtxo[]; from: string; deposit: string; units: bigint; feeRateSatPerByte: number }) {
  if (!p.utxos.length) throw new Error("This wallet has no TEXITcoin for the network fee.");
  if (p.units <= 0n) throw new Error("No TSD to send.");
  const total = p.utxos.reduce((s, u) => s + u.sats, 0);
  const feeNoChange = Math.ceil(estimateSize(p.utxos.length, 1) * p.feeRateSatPerByte);
  const feeWithChange = Math.ceil(estimateSize(p.utxos.length, 2) * p.feeRateSatPerByte);
  const change = total - REFERENCE_SATS - feeWithChange;
  const withChange = change >= DUST_SATS;
  const fee = withChange ? feeWithChange : total - REFERENCE_SATS;
  if (total - REFERENCE_SATS - feeNoChange < 0) {
    throw new Error("This wallet needs a little more TEXITcoin (about 0.0001 TXC) to pay the network fee.");
  }
  if (fee > MAX_NETWORK_FEE_SATS) throw new Error("Network fee would be unusually high — please contact support.");
  const tx = new Transaction(TX_OPTS);
  const fromScript = p2pkhScript(p.from);
  for (const u of p.utxos) {
    tx.addInput({ txid: u.txid, index: u.vout, witnessUtxo: { script: hex.decode(u.script), amount: BigInt(u.sats) } });
  }
  if (withChange) tx.addOutput({ script: fromScript, amount: BigInt(change) });
  tx.addOutput({ script: opReturn(omniSimpleSendData(p.units)), amount: 0n });
  tx.addOutput({ script: p2pkhScript(p.deposit), amount: BigInt(REFERENCE_SATS) });
  return { tx, networkFeeSats: fee };
}

/** Signs every input with the sender key and returns raw hex + txid. */
export function signSweepTx(tx: Transaction, privateKey: Uint8Array) {
  tx.sign(privateKey);
  tx.finalize();
  return { hex: tx.hex, txid: tx.id };
}

/**
 * Server-side check of a signed sweep: only allowed outputs (optional change
 * back to the sender, exactly one TSD simple-send for `units`, and the
 * reference to our deposit address last). Returns the txid.
 */
export function checkSignedSweep(rawHex: string, exp: { from: string; deposit: string; units: bigint }): string {
  const tx = Transaction.fromRaw(hex.decode(rawHex), TX_OPTS);
  const n = tx.outputsLength;
  if (n < 2 || n > 3) throw new Error("Unexpected outputs in the sweep transaction.");
  const fromScript = p2pkhScript(exp.from);
  const depScript = p2pkhScript(exp.deposit);
  const data = opReturn(omniSimpleSendData(exp.units));
  let opReturns = 0;
  for (let i = 0; i < n; i++) {
    const o = tx.getOutput(i);
    const s = o.script!;
    const last = i === n - 1;
    if (last) {
      if (!same(s, depScript)) throw new Error("The transfer doesn't go to the VectorPay deposit address.");
    } else if (same(s, data)) {
      if (o.amount !== 0n) throw new Error("Bad data output.");
      opReturns++;
    } else if (!same(s, fromScript)) {
      throw new Error("The transaction pays somewhere it shouldn't.");
    }
  }
  if (opReturns !== 1) throw new Error("The transaction doesn't carry the expected TSD amount.");
  if (!tx.inputsLength) throw new Error("No inputs.");
  return tx.id;
}

/* ─── signed ownership proof (TEXITcoin signed message, BIP-137 style) ─── */

function varint(n: number): Uint8Array {
  return n < 0xfd ? Uint8Array.of(n) : Uint8Array.of(0xfd, n & 0xff, (n >> 8) & 0xff);
}

export function txcMessageHash(message: string) {
  const enc = new TextEncoder();
  const prefix = enc.encode("\x1aTEXITcoin Signed Message:\n");
  const msg = enc.encode(message);
  const all = new Uint8Array(prefix.length + 3 + msg.length);
  const vi = varint(msg.length);
  all.set(prefix, 0);
  all.set(vi, prefix.length);
  all.set(msg, prefix.length + vi.length);
  return sha256(sha256(all.slice(0, prefix.length + vi.length + msg.length)));
}

/** Compressed-key signature in the base64 format verifyTxcMessage accepts. */
export function signTxcMessage(privateKey: Uint8Array, message: string): string {
  const sig = secp256k1.sign(txcMessageHash(message), privateKey, { prehash: false, format: "recovered" });
  const out = new Uint8Array(65);
  out[0] = 27 + 4 + sig[0]!;
  out.set(sig.slice(1), 1);
  return base64.encode(out);
}

export function sweepProofMessage(reference: string, from: string, deposit: string, txid: string) {
  // Must match buildProofMessage() in verify.server.ts.
  return [
    "BeeKeeper cash-out proof",
    `order: ${reference}`,
    "chain: txc",
    "asset: TSD",
    `from: ${from}`,
    `to: ${deposit}`,
    `txids: ${txid}`,
  ].join("\n");
}
