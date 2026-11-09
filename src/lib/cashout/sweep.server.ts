// TSD sweep cash-out (server side). The browser derives the key from the
// customer's recovery phrase, signs the transfer and an ownership proof; this
// module only ever sees public data: the address, the signed transaction and
// the signature. It re-checks everything before broadcasting.
import { hex } from "@scure/base";
import { randomBytes } from "node:crypto";
import { checkSignedSweep, p2pkhScript, sweepProofMessage, tsdUnits, type SweepUtxo } from "./sweep-tx";
import { sweepQuote, sweepWeekStart } from "./sweep-fee";

export const SWEEP_SOURCE = "vectorpay_sweep";
/** Sweeps with a payout above this wait for an ops review before "paying". */
export const SWEEP_REVIEW_OVER_USD = 2500;

// Best-effort per-isolate throttles: scantxoutset runs a full UTXO-set scan on
// the node and blocks other RPC work (including the deposit verifier), so a
// signed-in user must not be able to trigger it in a tight loop.
const lastPrepare = new Map<string, number>();
const PREPARE_COOLDOWN_MS = 20_000;
type ScanResult = { unspents: { txid: string; vout: number; scriptPubKey: string; amount: number }[] };
const scanCache = new Map<string, { at: number; scan: ScanResult }>();
const SCAN_CACHE_MS = 60_000;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function txcRpc<T>(method: string, params: unknown[]): Promise<T> {
  const raw = process.env["TXC_RPC_URL"] ?? process.env["TXC_RPC_ADDRESS"];
  const user = process.env["TXC_RPC_USER"];
  const pass = process.env["TXC_RPC_PASS"] ?? process.env["TXC_RPC_PASSWORD"];
  if (!raw || !user || !pass) throw new Error("TEXITcoin network access isn't configured.");
  const url = raw.startsWith("http") ? raw : `https://${raw}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "text/plain", authorization: "Basic " + btoa(`${user}:${pass}`) },
    body: JSON.stringify({ jsonrpc: "1.0", id: "vp-sweep", method, params }),
  });
  const j = (await res.json()) as { result: T; error: { message: string } | null };
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

async function depositTxc() {
  const { depositAddressFor } = await import("./verify.server");
  const d = await depositAddressFor("txc");
  if (!d) throw new Error("TSD cash-outs aren't open yet.");
  return d;
}

async function tsdBalance(address: string) {
  const b = await txcRpc<{ balance: string }>("omni_getbalance", [address, 39]);
  return b.balance;
}

async function priorSweepsThisWeek(userId: string) {
  const start = sweepWeekStart(new Date());
  const { count } = await (await admin())
    .from("crypto_transactions")
    .select("id", { count: "exact", head: true })
    .eq("customer_user_id", userId)
    .eq("source", SWEEP_SOURCE)
    .not("status", "in", "(failed,cancelled)")
    .gte("created_at", start.toISOString());
  return { count: count ?? 0, weekStart: start.toISOString() };
}

async function accountBasics(userId: string) {
  const db = await admin();
  const { data: profile } = await db.from("customer_profiles").select("*").eq("user_id", userId).maybeSingle();
  const { defaultBankFor } = await import("@/lib/account/links.server");
  const bank = await defaultBankFor(userId);
  return { profile, bank };
}

export async function prepareSweep(userId: string, address: string) {
  p2pkhScript(address); // throws for non-TEXITcoin addresses
  const last = lastPrepare.get(userId) ?? 0;
  if (Date.now() - last < PREPARE_COOLDOWN_MS) throw new Error("Give it a few seconds before checking again.");
  lastPrepare.set(userId, Date.now());
  const { profile, bank } = await accountBasics(userId);
  if (!profile) throw new Error("Add your name and address on your account first.");
  if (!bank) throw new Error("Link a payout bank on your account first.");
  const deposit = await depositTxc();
  if (address === deposit) throw new Error("That's VectorPay's own address.");

  const balance = await tsdBalance(address);
  const cached = scanCache.get(address);
  let scan: ScanResult | null = cached && Date.now() - cached.at < SCAN_CACHE_MS ? cached.scan : null;
  for (let i = 0; i < 3 && !scan; i++) {
    try {
      scan = await txcRpc<ScanResult>("scantxoutset", ["start", [`addr(${address})`]]);
      scanCache.set(address, { at: Date.now(), scan });
    } catch (e) {
      if (!/in progress/i.test((e as Error).message) || i === 2) throw new Error("Couldn't read the wallet balance right now. Please try again in a minute.");
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  const utxos: SweepUtxo[] = (scan?.unspents ?? []).slice(0, 50).map((u) => ({
    txid: u.txid, vout: u.vout, script: u.scriptPubKey, sats: Math.round(u.amount * 1e8),
  }));
  let feeRateSatPerByte = 10;
  try {
    const f = await txcRpc<{ feerate?: number }>("estimatesmartfee", [6]);
    if (f.feerate) feeRateSatPerByte = Math.max(10, Math.ceil((f.feerate * 1e8) / 1000));
  } catch {
    /* keep default */
  }
  const prior = await priorSweepsThisWeek(userId);
  const quote = sweepQuote(Number(balance), prior.count);
  const reference = `VPS-${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`;
  return {
    reference,
    address,
    deposit,
    tsd: balance,
    utxos,
    txcSats: utxos.reduce((s, u) => s + u.sats, 0),
    feeRateSatPerByte,
    quote,
    bank: { institution: bank.institution, mask: bank.mask },
  };
}

export async function submitSweep(
  userId: string,
  input: { reference: string; from: string; tsd: string; signedHex: string; proofSignature: string },
) {
  if (!/^VPS-[A-Z0-9]{8,20}$/.test(input.reference)) throw new Error("Bad reference.");
  const db = await admin();
  const { data: exists } = await db.from("crypto_transactions").select("id").eq("external_reference", input.reference).maybeSingle();
  if (exists) throw new Error("This cash-out was already submitted.");

  const { profile, bank } = await accountBasics(userId);
  if (!profile || !bank) throw new Error("Your account needs a name, address and payout bank first.");
  const deposit = await depositTxc();

  // The customer must sweep their whole current balance, exactly as signed.
  const balance = await tsdBalance(input.from);
  const units = tsdUnits(input.tsd);
  if (units <= 0n || units !== tsdUnits(balance)) throw new Error("Your TSD balance changed. Please check it again.");
  const txid = checkSignedSweep(input.signedHex, { from: input.from, deposit, units });

  // A signed transfer can only be submitted once, ever — a replay under a new
  // reference would otherwise create a zombie order that never credits.
  const { data: dup } = await db.from("cashout_transfers").select("id").eq("chain", "txc").eq("txid", txid).maybeSingle();
  if (dup) throw new Error("This transfer was already submitted.");

  const { verifyTxcMessage, recordTransfers } = await import("./verify.server");
  const proof = sweepProofMessage(input.reference, input.from, deposit, txid);
  if (!verifyTxcMessage(input.from, proof, input.proofSignature)) throw new Error("Ownership proof didn't check out.");

  const prior = await priorSweepsThisWeek(userId);
  const tsdAmount = Number(balance);
  const quote = sweepQuote(tsdAmount, prior.count);
  if (quote.payout < 1) throw new Error("This balance is too small to cash out after the fee.");

  const now = new Date().toISOString();
  const email = (profile.email as string | null) ?? null;
  const reviewRequired = quote.payout > SWEEP_REVIEW_OVER_USD;
  const payload: Record<string, unknown> = {
    sweep: true,
    flat_fee_usd: quote.fee,
    fee_rule: quote.free ? "free_weekly_ach" : "extra_ach_this_week",
    week_start: prior.weekStart,
    from_address: input.from,
    ...(reviewRequired ? { review_required: true } : {}),
    customer_address: {
      line1: profile.address_line1, line2: profile.address_line2, city: profile.city,
      state: profile.state, postal_code: profile.postal_code, country: profile.country ?? "US",
    },
  };
  const { data: order, error } = await db
    .from("crypto_transactions")
    .insert({
      direction: "cashout",
      status: "pending",
      merchant_name: profile.full_name,
      merchant_email: email,
      asset: "TSD",
      chain: "txc",
      asset_amount: tsdAmount,
      usd_amount: tsdAmount,
      rate: 1,
      fee_usd: quote.fee,
      fee_bps: 0,
      discount_bps: 0,
      external_reference: input.reference,
      source: SWEEP_SOURCE,
      customer_user_id: userId,
      customer_verified_at: now,
      onchain_txid: txid,
      deposit_address: deposit,
      payload: payload as never,
      occurred_at: now,
      status_history: [{ status: "pending", at: now, by: "customer", note: "TSD sweep signed in the customer's browser" }] as never,
    })
    .select("id")
    .single();
  if (error || !order) throw new Error("Couldn't create the cash-out. Nothing was sent.");

  await recordTransfers(db, order.id, [
    {
      chain: "txc", asset: "TSD", usd: tsdAmount, asset_amount: tsdAmount, from_address: input.from,
      destination_address: deposit, txids: [txid], proof_message: proof, proof_signature: input.proofSignature,
    },
  ]);

  try {
    const sent = await txcRpc<string>("sendrawtransaction", [input.signedHex]);
    if (sent !== txid) console.error("[sweep] node txid differs", sent, txid);
  } catch (e) {
    const msg = (e as Error).message;
    await db
      .from("crypto_transactions")
      .update({ status: "failed", status_history: [{ status: "pending", at: now, by: "customer" }, { status: "failed", at: new Date().toISOString(), by: "sweep", note: `Broadcast refused: ${msg.slice(0, 200)}` }] as never })
      .eq("id", order.id);
    // The transaction never existed on chain, so delete the transfer rows:
    // the customer's retry signs the identical txid, and a rejected row left
    // behind would block that txid from ever being credited.
    await db.from("cashout_transfers").delete().eq("transaction_id", order.id);
    throw new Error("The TEXITcoin network didn't accept the transfer, so nothing was sent. Please try again.");
  }

  // Attach the account's default bank (also runs the deposit verifier). The
  // coins have already moved at this point, so a failure here must NOT surface
  // as an order failure — flag it for ops and tell the customer it's pending.
  let bankPending = false;
  try {
    const { attachAccountBank } = await import("@/lib/plaid/checkout.server");
    await attachAccountBank(input.reference, userId);
  } catch (e) {
    bankPending = true;
    console.error("[sweep] bank attach failed", e);
    await db
      .from("crypto_transactions")
      .update({
        payload: { ...payload, bank_attach_failed: true } as never,
        status_history: [
          { status: "pending", at: now, by: "customer", note: "TSD sweep signed in the customer's browser" },
          { status: "pending", at: new Date().toISOString(), by: "sweep", note: `Transfer broadcast but bank attach failed: ${(e as Error).message.slice(0, 200)} — attach the account bank from /admin` },
        ] as never,
      })
      .eq("id", order.id);
  }

  try {
    const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
    await emailOrderUpdate(order.id, "pending");
  } catch (e) {
    console.error("[sweep] email failed", e);
  }
  try {
    const { alertNewOrder } = await import("@/lib/alerts/telegram.server");
    await alertNewOrder({
      direction: "cashout", reference: input.reference, source: "VectorPay TSD sweep", name: profile.full_name, email,
      asset: "TSD", assetAmount: tsdAmount, chain: "txc", usd: tsdAmount, fee: quote.fee,
      note: [
        reviewRequired ? `Over $${SWEEP_REVIEW_OVER_USD} — holds for ops review before paying` : null,
        bankPending ? "Bank attach FAILED — attach the account bank from /admin" : null,
      ].filter(Boolean).join(" · ") || null,
    });
  } catch (e) {
    console.error("[sweep] alert failed", e);
  }
  return { reference: input.reference, txid, fee: quote.fee, payout: quote.payout, bankPending, review: reviewRequired, bank: { institution: bank.institution, mask: bank.mask } };
}

/** Customer-owned sweep status; re-checks the chain while it's still open. */
export async function sweepStatus(userId: string, reference: string) {
  const db = await admin();
  const { data: o } = await db
    .from("crypto_transactions")
    .select("id, status, onchain_txid, payload, customer_user_id, source")
    .eq("external_reference", reference)
    .maybeSingle();
  if (!o || o.customer_user_id !== userId || o.source !== SWEEP_SOURCE) throw new Error("Cash-out not found.");
  let status = o.status as string;
  if (!["paying", "paid", "completed", "failed", "cancelled"].includes(status)) {
    const { verifyCashoutOrder } = await import("./verify.server");
    await verifyCashoutOrder(o.id);
    const { data: again } = await db.from("crypto_transactions").select("status").eq("id", o.id).single();
    status = (again?.status as string) ?? status;
  }
  return { status, txid: o.onchain_txid };
}

export const _test = { hex };
