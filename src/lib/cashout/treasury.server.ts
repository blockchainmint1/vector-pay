// Treasury: live balances of our shared deposit wallets, reconciled against the ledger.
// Read-only — only public addresses and public chain data are used.
import { allDepositAddresses } from "./deposit-addresses.server";
import { base58check } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";

const EVM_TOKENS: Record<string, Record<string, string>> = {
  eth: { USDC: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", USDT: "0xdac17f958d2ee523a2206206994597c13d831ec7" },
  base: { USDC: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", USDT: "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2" },
  bsc: { USDC: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d", USDT: "0x55d398326f99059ff775485246999027b3197955" },
};
const NATIVE: Record<string, string> = { eth: "ETH", base: "ETH", bsc: "BNB", tron: "TRX", txc: "TXC" };
const RPC: Record<string, string> = {
  eth: "https://ethereum-rpc.publicnode.com",
  base: "https://base-rpc.publicnode.com",
  bsc: "https://bsc-rpc.publicnode.com",
};
const TRON_USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const TSD_PROPERTY_ID = 39;

export type Holding = { chain: string; asset: string; address: string; onchain: number | null; error?: string; gas?: boolean };

async function evm<T>(chain: string, method: string, params: unknown[]): Promise<T> {
  const url = process.env[`${chain.toUpperCase()}_RPC_URL`] || RPC[chain]!;
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = (await res.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}

async function evmHoldings(chain: string, address: string): Promise<Holding[]> {
  const out: Holding[] = [];
  const pad = address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  for (const [asset, token] of Object.entries(EVM_TOKENS[chain] ?? {})) {
    try {
      const [bal, dec] = await Promise.all([
        evm<string>(chain, "eth_call", [{ to: token, data: "0x70a08231" + pad }, "latest"]),
        evm<string>(chain, "eth_call", [{ to: token, data: "0x313ce567" }, "latest"]),
      ]);
      out.push({ chain, asset, address, onchain: Number(BigInt(bal)) / 10 ** Number(BigInt(dec)) });
    } catch (e) {
      out.push({ chain, asset, address, onchain: null, error: (e as Error).message });
    }
  }
  try {
    const wei = await evm<string>(chain, "eth_getBalance", [address, "latest"]);
    out.push({ chain, asset: NATIVE[chain]!, address, onchain: Number(BigInt(wei)) / 1e18, gas: true });
  } catch (e) {
    out.push({ chain, asset: NATIVE[chain]!, address, onchain: null, error: (e as Error).message, gas: true });
  }
  return out;
}

function tronToHex(addr: string) {
  return Array.from(base58check(sha256).decode(addr), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function tronHoldings(address: string): Promise<Holding[]> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env["TRONGRID_API_KEY"]) headers["TRON-PRO-API-KEY"] = process.env["TRONGRID_API_KEY"]!;
  const out: Holding[] = [];
  try {
    const res = await fetch("https://api.trongrid.io/wallet/triggerconstantcontract", {
      method: "POST",
      headers,
      body: JSON.stringify({
        owner_address: tronToHex(address),
        contract_address: tronToHex(TRON_USDT),
        function_selector: "balanceOf(address)",
        parameter: tronToHex(address).slice(2).padStart(64, "0"),
      }),
    });
    const j = (await res.json()) as { constant_result?: string[] };
    const hex = j.constant_result?.[0];
    out.push({ chain: "tron", asset: "USDT", address, onchain: hex ? Number(BigInt("0x" + hex)) / 1e6 : 0 });
  } catch (e) {
    out.push({ chain: "tron", asset: "USDT", address, onchain: null, error: (e as Error).message });
  }
  try {
    const res = await fetch("https://api.trongrid.io/wallet/getaccount", { method: "POST", headers, body: JSON.stringify({ address, visible: true }) });
    const j = (await res.json()) as { balance?: number };
    out.push({ chain: "tron", asset: "TRX", address, onchain: (j.balance ?? 0) / 1e6, gas: true });
  } catch (e) {
    out.push({ chain: "tron", asset: "TRX", address, onchain: null, error: (e as Error).message, gas: true });
  }
  return out;
}

async function txcRpc<T>(method: string, params: unknown[]): Promise<T> {
  const raw = process.env["TXC_RPC_URL"] ?? process.env["TXC_RPC_ADDRESS"];
  const user = process.env["TXC_RPC_USER"];
  const pass = process.env["TXC_RPC_PASS"] ?? process.env["TXC_RPC_PASSWORD"];
  if (!raw || !user || !pass) throw new Error("TEXITcoin node access isn't configured");
  const url = raw.startsWith("http") ? raw : `https://${raw}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "text/plain", authorization: "Basic " + Buffer.from(`${user}:${pass}`).toString("base64") },
    body: JSON.stringify({ jsonrpc: "1.0", id: "vp", method, params }),
  });
  const j = (await res.json()) as { result: T; error: { message: string } | null };
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

async function txcHoldings(address: string): Promise<Holding[]> {
  try {
    const b = await txcRpc<{ balance: string }>("omni_getbalance", [address, TSD_PROPERTY_ID]);
    return [{ chain: "txc", asset: "TSD", address, onchain: Number(b.balance) }];
  } catch (e) {
    return [{ chain: "txc", asset: "TSD", address, onchain: null, error: (e as Error).message }];
  }
}

export type ReconRow = Holding & { credited: number; pending: number; difference: number | null; state: "ok" | "short" | "extra" | "unknown" };

/** Balances per chain/asset vs. what the ledger says we credited. */
export async function treasuryReport(admin: Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"]) {
  const addrs = await allDepositAddresses();
  const jobs: Promise<Holding[]>[] = [];
  for (const chain of ["eth", "base", "bsc"]) if (addrs[chain]) jobs.push(evmHoldings(chain, addrs[chain]!));
  if (addrs["tron"]) jobs.push(tronHoldings(addrs["tron"]!));
  if (addrs["txc"]) jobs.push(txcHoldings(addrs["txc"]!));
  const holdings = (await Promise.all(jobs)).flat();

  const { data: rows } = await admin.from("cashout_transfers").select("chain, asset, status, credited_amount, claimed_amount");
  const credited = new Map<string, number>();
  const pending = new Map<string, number>();
  for (const r of rows ?? []) {
    const k = `${r.chain}:${String(r.asset).toUpperCase()}`;
    if (r.status === "credited") credited.set(k, (credited.get(k) ?? 0) + Number(r.credited_amount ?? 0));
    else if (r.status === "pending" || r.status === "confirming") pending.set(k, (pending.get(k) ?? 0) + Number(r.claimed_amount ?? 0));
  }

  const recon: ReconRow[] = holdings.map((h) => {
    const k = `${h.chain}:${h.asset}`;
    const c = h.gas ? 0 : credited.get(k) ?? 0;
    const diff = h.onchain == null ? null : Math.round((h.onchain - c) * 1e6) / 1e6;
    const state: ReconRow["state"] = diff == null ? "unknown" : h.gas ? "ok" : Math.abs(diff) < 0.01 ? "ok" : diff < 0 ? "short" : "extra";
    return { ...h, credited: c, pending: h.gas ? 0 : pending.get(k) ?? 0, difference: diff, state };
  });

  // Payouts owed: cash-outs whose coins are credited but the bank payout isn't marked paid yet.
  const { data: owed } = await admin
    .from("crypto_transactions")
    .select("usd_amount, fee_usd, status")
    .eq("direction", "cashout")
    .in("status", ["confirming", "review", "paying"]);
  const payoutsOwedUsd = (owed ?? []).reduce((s, o) => s + Number(o.usd_amount ?? 0) - Number(o.fee_usd ?? 0), 0);

  return { addresses: addrs, recon, payoutsOwedUsd, ordersOwed: owed?.length ?? 0, checkedAt: new Date().toISOString() };
}
