// Cash-out deposit attribution (see Beekeeper docs/vectorpay-cashout-proof.md).
// One shared deposit address per chain; deposits are credited to an order only
// when the sender's signature proves ownership AND the chain confirms the txid.
// Amounts are never used for matching; we credit the on-chain amount.
import { createHmac } from "crypto";
import { verifyMessage as evmVerifyMessage } from "viem";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { base58check, base64, bech32 } from "@scure/base";
import { allDepositAddresses } from "./deposit-addresses.server";

export type Check = { id: string; label: string; status: "pass" | "warn" | "fail"; detail: string };

export type IncomingTransfer = {
  chain?: string;
  asset?: string;
  usd?: string | number;
  asset_amount?: string | number;
  destination_address?: string;
  from_address?: string;
  txids?: string[];
  proof_message?: string;
  proof_signature?: string;
};

const EVM_CHAINS = ["eth", "base", "bsc"] as const;
const MIN_CONFIRMATIONS: Record<string, number> = { eth: 6, base: 10, bsc: 15, tron: 19, txc: 1 };

const TOKENS: Record<string, Record<string, string>> = {
  eth: {
    USDC: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    USDT: "0xdac17f958d2ee523a2206206994597c13d831ec7",
  },
  base: {
    USDC: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    USDT: "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2",
  },
  bsc: {
    USDC: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
    USDT: "0x55d398326f99059ff775485246999027b3197955",
  },
  tron: { USDT: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t" },
};
const TSD_PROPERTY_ID = 39;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const DEFAULT_RPC: Record<string, string> = {
  eth: "https://ethereum-rpc.publicnode.com",
  base: "https://base-rpc.publicnode.com",
  bsc: "https://bsc-rpc.publicnode.com",
};

export async function depositAddressFor(chain: string): Promise<string | null> {
  return (await allDepositAddresses())[chain] ?? null;
}

export function buildProofMessage(ref: string, t: IncomingTransfer): string {
  return [
    "BeeKeeper cash-out proof",
    `order: ${ref}`,
    `chain: ${t.chain ?? ""}`,
    `asset: ${t.asset ?? ""}`,
    `from: ${t.from_address ?? ""}`,
    `to: ${t.destination_address ?? ""}`,
    `txids: ${(t.txids ?? []).join(",")}`,
  ].join("\n");
}

/* ─── TEXITcoin BIP-137 signature ─────────────────────────────────── */

function varint(n: number): Uint8Array {
  if (n < 0xfd) return Uint8Array.of(n);
  return Uint8Array.of(0xfd, n & 0xff, (n >> 8) & 0xff);
}
function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
const enc = new TextEncoder();

function txcMessageHash(message: string) {
  const msg = enc.encode(message);
  return sha256(sha256(concat(enc.encode("\x1aTEXITcoin Signed Message:\n"), varint(msg.length), msg)));
}

function hash160(b: Uint8Array) {
  return ripemd160(sha256(b));
}

function eq(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function verifyTxcMessage(address: string, message: string, signature: string): boolean {
  try {
    const sig = base64.decode(signature.trim());
    if (sig.length !== 65) return false;
    const header = sig[0]!;
    if (header < 27 || header > 42) return false;
    const rec = (header - 27) & 3;
    const compressed = header - 27 >= 4;
    const recovered = new Uint8Array(65);
    recovered[0] = rec;
    recovered.set(sig.slice(1), 1);
    const pub = secp256k1.recoverPublicKey(recovered, txcMessageHash(message), { prehash: false });
    const point = secp256k1.Point.fromBytes(pub);
    const h = hash160(point.toBytes(compressed));
    const addr = address.trim();
    if (/^txc1/i.test(addr)) {
      const { words } = bech32.decode(addr as `${string}1${string}`);
      return eq(bech32.fromWords(words.slice(1)), h);
    }
    const payload = base58check(sha256).decode(addr);
    // P2PKH: version + hash160(pubkey). Also accept P2SH-P2WPKH.
    if (eq(payload.slice(1), h)) return true;
    const redeem = concat(Uint8Array.of(0x00, 0x14), h);
    return eq(payload.slice(1), hash160(redeem));
  } catch {
    return false;
  }
}

/* ─── chain reads ─────────────────────────────────────────────────── */

type ChainResult = { ok: boolean; amount: number; detail: string; confirmations?: number };

async function evmRpc<T>(chain: string, method: string, params: unknown[]): Promise<T> {
  const url = process.env[`${chain.toUpperCase()}_RPC_URL`] || DEFAULT_RPC[chain]!;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const json = (await res.json()) as { result?: T; error?: { message: string } };
  if (json.error) throw new Error(json.error.message);
  return json.result as T;
}

const decimalsCache = new Map<string, number>();
async function evmDecimals(chain: string, token: string) {
  const key = `${chain}:${token}`;
  if (decimalsCache.has(key)) return decimalsCache.get(key)!;
  const hex = await evmRpc<string>(chain, "eth_call", [{ to: token, data: "0x313ce567" }, "latest"]);
  const d = Number(BigInt(hex));
  decimalsCache.set(key, d);
  return d;
}

function units(raw: bigint, decimals: number) {
  return Number(raw) / 10 ** decimals;
}

async function readEvm(chain: string, asset: string, txid: string, from: string, to: string): Promise<ChainResult> {
  const token = TOKENS[chain]?.[asset];
  if (!token) return { ok: false, amount: 0, detail: `${asset} on ${chain} isn't supported` };
  const receipt = await evmRpc<{
    status: string;
    blockNumber: string;
    logs: { address: string; topics: string[]; data: string }[];
  } | null>(chain, "eth_getTransactionReceipt", [txid]);
  if (!receipt) return { ok: false, amount: 0, detail: "Not found on chain yet" };
  if (receipt.status !== "0x1") return { ok: false, amount: 0, detail: "Transaction reverted" };
  const pad = (a: string) => "0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  let raw = 0n;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== token) continue;
    if (log.topics[0] !== TRANSFER_TOPIC) continue;
    if (log.topics[1]?.toLowerCase() !== pad(from) || log.topics[2]?.toLowerCase() !== pad(to)) continue;
    raw += BigInt(log.data);
  }
  if (raw === 0n) return { ok: false, amount: 0, detail: `No ${asset} transfer from sender to our deposit address` };
  const head = BigInt(await evmRpc<string>(chain, "eth_blockNumber", []));
  const confirmations = Number(head - BigInt(receipt.blockNumber)) + 1;
  const amount = units(raw, await evmDecimals(chain, token));
  return { ok: true, amount, confirmations, detail: `${amount} ${asset}, ${confirmations} confirmations` };
}

function tronHexToBase58(hex: string) {
  const h = hex.replace(/^0x/, "").slice(-40);
  const bytes = Uint8Array.from(("41" + h).match(/../g)!.map((b) => parseInt(b, 16)));
  return base58check(sha256).encode(bytes);
}

async function readTron(asset: string, txid: string, from: string, to: string): Promise<ChainResult> {
  const token = TOKENS["tron"]?.[asset];
  if (!token) return { ok: false, amount: 0, detail: `${asset} on TRON isn't supported` };
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env["TRONGRID_API_KEY"]) headers["TRON-PRO-API-KEY"] = process.env["TRONGRID_API_KEY"]!;
  const res = await fetch("https://api.trongrid.io/wallet/gettransactioninfobyid", {
    method: "POST",
    headers,
    body: JSON.stringify({ value: txid.replace(/^0x/, "") }),
  });
  const info = (await res.json()) as {
    blockNumber?: number;
    receipt?: { result?: string };
    log?: { address: string; topics: string[]; data: string }[];
  };
  if (!info.blockNumber) return { ok: false, amount: 0, detail: "Not found on chain yet" };
  if (info.receipt?.result && info.receipt.result !== "SUCCESS")
    return { ok: false, amount: 0, detail: `Transaction ${info.receipt.result}` };
  let raw = 0n;
  for (const log of info.log ?? []) {
    if (tronHexToBase58(log.address) !== token) continue;
    if ("0x" + log.topics[0] !== TRANSFER_TOPIC) continue;
    if (tronHexToBase58(log.topics[1] ?? "") !== from || tronHexToBase58(log.topics[2] ?? "") !== to) continue;
    raw += BigInt("0x" + log.data);
  }
  if (raw === 0n) return { ok: false, amount: 0, detail: `No ${asset} transfer from sender to our deposit address` };
  const nowRes = await fetch("https://api.trongrid.io/wallet/getnowblock", { method: "POST", headers });
  const now = (await nowRes.json()) as { block_header?: { raw_data?: { number?: number } } };
  const confirmations = (now.block_header?.raw_data?.number ?? info.blockNumber) - info.blockNumber + 1;
  const amount = units(raw, 6);
  return { ok: true, amount, confirmations, detail: `${amount} ${asset}, ${confirmations} confirmations` };
}

async function txcRpc<T>(method: string, params: unknown[]): Promise<T> {
  const raw = process.env["TXC_RPC_URL"] ?? process.env["TXC_RPC_ADDRESS"];
  const user = process.env["TXC_RPC_USER"];
  const pass = process.env["TXC_RPC_PASS"] ?? process.env["TXC_RPC_PASSWORD"];
  if (!raw || !user || !pass) throw new Error("TEXITcoin node access isn't configured yet");
  const url = raw.startsWith("http") ? raw : `https://${raw}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "text/plain",
      authorization: "Basic " + Buffer.from(`${user}:${pass}`).toString("base64"),
    },
    body: JSON.stringify({ jsonrpc: "1.0", id: "vp", method, params }),
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error(`TEXITcoin node rejected our login (HTTP ${res.status})`);
  const json = (await res.json()) as { result: T; error: { message: string } | null };
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

type OmniTx = {
  txid: string;
  sendingaddress: string;
  referenceaddress?: string;
  propertyid?: number;
  amount?: string;
  valid?: boolean;
  confirmations?: number;
  blocktime?: number;
};

async function readTxc(txid: string, from: string, to: string): Promise<ChainResult> {
  const tx = await txcRpc<OmniTx>("omni_gettransaction", [txid]);
  if (!tx.valid) return { ok: false, amount: 0, detail: "Omni transaction is not valid" };
  if (tx.propertyid !== TSD_PROPERTY_ID) return { ok: false, amount: 0, detail: "Not a TSD transfer" };
  if (tx.sendingaddress !== from || tx.referenceaddress !== to)
    return { ok: false, amount: 0, detail: "TSD transfer isn't from sender to our deposit address" };
  const amount = Number(tx.amount ?? 0);
  return { ok: true, amount, confirmations: tx.confirmations ?? 0, detail: `${amount} TSD, ${tx.confirmations ?? 0} confirmations` };
}

/** TSD with no txids: unclaimed TSD transfers from `from` to our address after the order was created. */
async function findTxcDeposits(from: string, to: string, sinceIso: string): Promise<string[]> {
  const since = Math.floor(new Date(sinceIso).getTime() / 1000);
  const txs = await txcRpc<OmniTx[]>("omni_listtransactions", [to, 500, 0]);
  return txs
    .filter(
      (t) =>
        t.valid &&
        t.propertyid === TSD_PROPERTY_ID &&
        t.sendingaddress === from &&
        t.referenceaddress === to &&
        (t.blocktime ?? since) >= since,
    )
    .map((t) => t.txid);
}

/* ─── orchestration ───────────────────────────────────────────────── */

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

/** Turns the webhook's transfers[] into one row per txid (or one claim row for TSD with no txids). */
export async function recordTransfers(admin: Admin, orderId: string, transfers: IncomingTransfer[]) {
  const rows = transfers.flatMap((t): Array<Record<string, unknown> & { txid: string | null }> => {
    const base = {
      transaction_id: orderId,
      chain: String(t.chain ?? "").toLowerCase(),
      asset: String(t.asset ?? "").toUpperCase(),
      from_address: t.from_address ?? null,
      to_address: t.destination_address ?? null,
      claimed_usd: t.usd !== undefined ? Number(t.usd) : null,
      claimed_amount: t.asset_amount !== undefined ? Number(t.asset_amount) : null,
      proof_message: t.proof_message ?? null,
      proof_signature: t.proof_signature ?? null,
      checks: [{ id: "txids_in_proof", label: "proof txids", status: "pass", detail: (t.txids ?? []).join(",") }],
    };
    const ids = (t.txids ?? []).filter(Boolean);
    return ids.length ? ids.map((txid) => ({ ...base, txid })) : [{ ...base, txid: null }];
  });
  // Repeat sends: skip rows this order already holds, and let a send that now
  // carries txids replace its earlier txid-less placeholder (proof-before-send).
  const { data: have } = await admin
    .from("cashout_transfers")
    .select("id, chain, from_address, txid, status")
    .eq("transaction_id", orderId);
  const existing = (have ?? []) as Array<{ id: string; chain: string; from_address: string | null; txid: string | null; status: string }>;
  for (const row of rows) {
    if (row.txid && existing.some((e) => e.chain === row["chain"] && e.txid === row.txid)) continue;
    if (!row.txid && existing.some((e) => e.chain === row["chain"] && e.from_address === row["from_address"])) continue;
    if (row.txid) {
      const placeholder = existing.find(
        (e) => !e.txid && e.chain === row["chain"] && e.from_address === row["from_address"] && e.status !== "verified",
      );
      if (placeholder) {
        await admin.from("cashout_transfers").delete().eq("id", placeholder.id);
        existing.splice(existing.indexOf(placeholder), 1);
      }
    }
    const { error } = await admin.from("cashout_transfers").insert(row as never);
    if (error && row.txid) {
      // Unique (chain, txid): this deposit is already attached to another order.
      await admin.from("cashout_transfers").insert({
        ...row,
        txid: `${row.txid}#dup-${orderId.slice(0, 8)}`,
        status: "rejected",
        checks: [{ id: "unique", label: "txid not used before", status: "fail", detail: `${row.txid} is already claimed by another order` }],
      } as never);
    }
  }
}

type TransferRow = {
  id: string;
  chain: string;
  asset: string;
  from_address: string | null;
  to_address: string | null;
  txid: string | null;
  proof_message: string | null;
  proof_signature: string | null;
  status: string;
  checks: unknown;
};

async function verifyOne(admin: Admin, ref: string, createdAt: string, row: TransferRow) {
  if (row.status === "credited" || row.status === "rejected") return;
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const proofTxids = (Array.isArray(row.checks) ? (row.checks as Check[]) : []).find((c) => c.id === "txids_in_proof");
  const from = row.from_address ?? "";
  const to = row.to_address ?? "";

  // 1. Our deposit address
  const ours = await depositAddressFor(row.chain);
  const toOk = !!ours && (EVM_CHAINS.includes(row.chain as never) ? ours.toLowerCase() === to.toLowerCase() : ours === to);
  add({ id: "deposit_address", label: "Sent to our deposit address", status: toOk ? "pass" : "fail", detail: ours ? to : "No deposit address configured for this chain" });

  // 2. Exact proof message
  const expected = buildProofMessage(ref, {
    chain: row.chain,
    asset: row.asset,
    from_address: from,
    destination_address: to,
    txids: proofTxids?.detail ? proofTxids.detail.split(",").filter(Boolean) : [],
  });
  const msgOk = !!row.proof_message && row.proof_message === expected;
  add({ id: "proof_message", label: "Proof message matches this order", status: msgOk ? "pass" : "fail", detail: msgOk ? `order ${ref}` : "Signed text doesn't match the order fields" });

  // 3. Signature
  let sigOk = false;
  if (row.proof_message && row.proof_signature && from) {
    try {
      if (EVM_CHAINS.includes(row.chain as never)) {
        sigOk = await evmVerifyMessage({ address: from as `0x${string}`, message: row.proof_message, signature: row.proof_signature as `0x${string}` });
      } else if (row.chain === "txc") {
        sigOk = verifyTxcMessage(from, row.proof_message, row.proof_signature);
      } else if (row.chain === "tron") {
        sigOk = false; // TRON signed-message verification is not supported by the wallet yet
      }
    } catch {
      sigOk = false;
    }
  }
  add({ id: "signature", label: "Sender signature valid", status: sigOk ? "pass" : "fail", detail: from || "No sending address" });

  // 4. Chain read
  let txids = row.txid ? [row.txid] : [];
  let chainRes: ChainResult = { ok: false, amount: 0, detail: "Not checked" };
  if (toOk && msgOk && sigOk) {
    try {
      if (!row.txid && row.chain === "txc") {
        const found = await findTxcDeposits(from, to, createdAt);
        const { data: used } = await admin.from("cashout_transfers").select("txid").eq("chain", "txc").in("txid", found.length ? found : ["-"]);
        const usedSet = new Set((used ?? []).map((u) => String(u.txid)));
        // Claim exactly one deposit per claim row so every txid is stored (and
        // de-duplicated) individually; extra deposits go to manual review.
        txids = found.filter((t) => !usedSet.has(t)).slice(0, 1);
        if (!txids.length) chainRes = { ok: false, amount: 0, detail: "No unclaimed TSD from this sender yet" };
      }
      let total = 0;
      let minConf = Infinity;
      const details: string[] = [];
      for (const txid of txids) {
        const r =
          row.chain === "txc" ? await readTxc(txid, from, to)
          : row.chain === "tron" ? await readTron(row.asset, txid, from, to)
          : await readEvm(row.chain, row.asset, txid, from, to);
        details.push(r.detail);
        if (!r.ok) {
          chainRes = { ok: false, amount: 0, detail: r.detail };
          total = -1;
          break;
        }
        total += r.amount;
        minConf = Math.min(minConf, r.confirmations ?? 0);
      }
      if (total >= 0 && txids.length) chainRes = { ok: true, amount: total, confirmations: minConf, detail: details.join("; ") };
    } catch (e) {
      chainRes = { ok: false, amount: 0, detail: e instanceof Error ? e.message : "Chain lookup failed" };
    }
  }
  const need = MIN_CONFIRMATIONS[row.chain] ?? 6;
  const confirmed = chainRes.ok && (chainRes.confirmations ?? 0) >= need;
  add({
    id: "onchain",
    label: "On-chain transfer confirmed",
    status: confirmed ? "pass" : chainRes.ok ? "warn" : "fail",
    detail: chainRes.ok && !confirmed ? `${chainRes.detail} (need ${need})` : chainRes.detail,
  });

  const failedHard = !toOk || !msgOk || !sigOk;
  const status = failedHard ? "rejected" : confirmed ? "credited" : chainRes.ok ? "confirming" : "pending";
  const keep = proofTxids ? [proofTxids] : [];
  const update: Record<string, unknown> = {
    checks: [...keep, ...checks],
    status,
    credited_amount: confirmed ? chainRes.amount : 0,
    verified_at: confirmed ? new Date().toISOString() : null,
  };
  // A TSD claim row adopts the first txid it found so it can't be claimed again.
  if (!row.txid && txids[0] && confirmed) update["txid"] = txids[0];
  const { error: upErr } = await admin.from("cashout_transfers").update(update as never).eq("id", row.id);
  if (upErr && update["txid"]) {
    // Unique (chain, txid): another order claimed this deposit first.
    await admin
      .from("cashout_transfers")
      .update({ status: "rejected", credited_amount: 0, verified_at: null, checks: [...keep, ...checks, { id: "unique", label: "txid not used before", status: "fail", detail: `${txids[0]} is already claimed by another order` }] } as never)
      .eq("id", row.id);
  }
}

/** Re-verifies every transfer on a cash-out order and advances its status. */
export async function verifyCashoutOrder(orderId: string, depth = 0): Promise<{ credited: number; fee: number; payout: number; transfers: number; needsBank: boolean }> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data: order } = await admin
    .from("crypto_transactions")
    .select("id, status, external_reference, created_at, fee_bps, discount_bps, status_history, source, bank_verified_at, api_client_id, account_ref, merchant_email, payload")
    .eq("id", orderId)
    .single();
  if (!order) throw new Error("Order not found");
  const { data: rows } = await admin.from("cashout_transfers").select("*").eq("transaction_id", orderId);
  for (const row of (rows ?? []) as TransferRow[]) {
    await verifyOne(admin, order.external_reference ?? "", order.created_at, row);
  }
  const { data: after } = await admin.from("cashout_transfers").select("status, credited_amount").eq("transaction_id", orderId);
  const list = after ?? [];
  const credited = list.reduce((s, r) => s + Number(r.credited_amount ?? 0), 0);
  const allSettled = list.length > 0 && list.every((r) => r.status === "credited" || r.status === "rejected");
  const anyCredited = list.some((r) => r.status === "credited");
  const netBps = Math.max(0, (order.fee_bps ?? 0) - (order.discount_bps ?? 0));
  // Flat per-order fee (TSD sweep: $5 for extra ACHs in a week), taken out of the payout.
  const flat = Math.max(0, Number(((order.payload ?? {}) as Record<string, unknown>)["flat_fee_usd"] ?? 0) || 0);
  const fee = Math.round(credited * netBps) / 10000 + flat;
  const payout = Math.max(0, Math.round((credited - fee) * 100) / 100);
  const hasBank = Boolean(order.bank_verified_at);

  // Money arrived but no payout bank on the order: attach the customer's saved
  // bank (verified on an earlier cash-out). authorizeSavedPayout re-runs this
  // verifier, which then advances the order to "paying".
  if (anyCredited && !hasBank && depth === 0 && order.external_reference) {
    const { findSavedBank } = await import("@/lib/plaid/saved-banks.server");
    const saved = await findSavedBank(order.api_client_id, order.account_ref, order.merchant_email);
    if (saved) {
      try {
        const { authorizeSavedPayout } = await import("@/lib/plaid/checkout.server");
        await authorizeSavedPayout({
          reference: order.external_reference,
          acceptedDisclaimers: ["Standing payout authorization from the customer's earlier verified cash-out."],
          note: "Deposit arrived — saved payout bank attached automatically",
          internal: true,
        });
        return { credited, fee, payout, transfers: list.length, needsBank: false };
      } catch (e) {
        console.error("[cashout] saved bank attach failed", e);
      }
    }
  }

  const terminal = ["paying", "paid", "completed", "failed", "cancelled"];
  const needsBank = anyCredited && !hasBank && !terminal.includes(order.status);
  if (!terminal.includes(order.status)) {
    let next: string | null = null;
    let note = "";
    let wireStatus = "";
    if (allSettled && anyCredited && hasBank) {
      const pl = (order.payload ?? {}) as Record<string, unknown>;
      if (pl["review_required"] && !pl["review_approved"]) {
        // Sweep over the review threshold: money is verified and the bank is
        // attached, but a human must approve before the order can pay out.
        next = "review";
        note = `Deposits verified: $${credited.toFixed(2)} credited, payout $${payout.toFixed(2)} — over the review threshold, waiting for ops approval`;
      } else {
        next = "paying";
        note = `Deposits verified: $${credited.toFixed(2)} credited, payout $${payout.toFixed(2)}`;
      }
    } else if (needsBank && order.source === "vectorpay_sweep") {
      // Account order: there is no checkout link the customer could use, so
      // never send the "add a payout bank" notice — ops attaches from /admin.
      next = "confirming";
      note = `BANK ATTACH NEEDED: deposits credited ($${credited.toFixed(2)}) — attach the account bank from /admin`;
    } else if (needsBank) {
      next = "confirming";
      note = `NEEDS BANK: deposits credited ($${credited.toFixed(2)}) but the customer hasn't linked a payout bank`;
      wireStatus = "needs_bank";
    } else if (list.some((r) => r.status === "confirming" || r.status === "credited")) {
      next = "confirming";
      note = "Deposit seen on chain, waiting for confirmations";
    }
    const history = Array.isArray(order.status_history) ? (order.status_history as { note?: string }[]) : [];
    const lastNote = history[history.length - 1]?.note ?? "";
    if (next && (next !== order.status || (wireStatus && !lastNote.startsWith("NEEDS BANK")))) {
      await admin
        .from("crypto_transactions")
        .update({
          status: next as never,
          status_history: [...history, { status: next, at: new Date().toISOString(), by: "deposit-verifier", note }] as never,
          // The one payout amount used everywhere: verified deposits minus fee.
          ...(next === "paying" || next === "review"
            ? { payload: { ...((order.payload ?? {}) as Record<string, unknown>), verified_credited: credited, verified_fee_usd: fee, verified_payout_usd: payout } as never }
            : {}),
        })
        .eq("id", orderId);
      {
        const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
        await emailOrderUpdate(orderId, next, { needsBank: Boolean(wireStatus) });
      }
      if (order.source === "beekeeper" && order.external_reference) {
        const site = (process.env["SITE_URL"] ?? "https://vector-pay.com").replace(/\/$/, "");
        await notifyBeekeeperStatus({
          reference: order.external_reference,
          status: wireStatus || next,
          detail: note,
          payout_usd: payout,
          ...(wireStatus ? { checkout_url: `${site}/checkout?reference=${encodeURIComponent(order.external_reference)}` } : {}),
        });
      }
    }
  }
  return { credited, fee, payout, transfers: list.length, needsBank };
}

/** Signed status update to Beekeeper's listener (x-beekeeper-signature: sha256=<hex>). */
export async function notifyBeekeeperStatus(body: { reference: string; status: string; detail?: string; payout_usd?: number; checkout_url?: string }) {
  const url = process.env["BEEKEEPER_STATUS_URL"]?.trim();
  const secret = (process.env["WALLET_PARTNER_KEEPER"] ?? process.env["BEEKEEPER_WEBHOOK_SECRET"] ?? process.env["BEEKEEPER_WEBHOOK"])?.trim();
  if (!url || !secret) return;
  const raw = JSON.stringify({ ...body, detail: body.detail?.slice(0, 300) });
  const sig = createHmac("sha256", secret).update(raw).digest("hex");
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-beekeeper-signature": `sha256=${sig}` },
      body: raw,
    });
  } catch {
    // non-fatal
  }
}
