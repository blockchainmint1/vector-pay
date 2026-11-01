import { allDepositAddresses } from "@/lib/cashout/deposit-addresses.server";
// Server-only orchestration for the hosted VectorPay checkout.
//
// Buy (topup):  customer links a bank → confidence gate → ACH debit authorized.
// Sell (cashout): customer links a payout bank → gets a deposit address → reports the txid.
//
// VectorPay is the system of record: every state change is written to
// public.crypto_transactions with an appended status history entry.
import { randomUUID } from "node:crypto";
import {
  authGet,
  balanceGet,
  createLinkToken,
  exchangePublicToken,
  identityGet,
  institutionName,
  plaidConfigured,
  plaidEnvName,
  seal,
  sealConfigured,
  signalEvaluate,
  unseal,
} from "./plaid.server";
import type { Database } from "@/integrations/supabase/types";
import type {
  AuthorizeResult,
  BankSummary,
  CheckoutOrder,
  GateCheck,
  RiskDecision,
} from "./types";

/** Live balance must clear the debit plus this cushion. */
const BALANCE_BUFFER_USD = 5;

interface SealedBank {
  accessToken: string;
  itemId: string;
  accountId: string;
  account: string;
  routing: string;
  institution: string | null;
  accountName: string;
  mask: string;
  subtype: string;
  holderNames: string[];
}

function env(name: string): string {
  return process.env[name] ?? "";
}

export async function depositAddresses(): Promise<Record<string, string>> {
  return allDepositAddresses();
}

export async function checkoutStatus() {
  const chains = Object.keys(await depositAddresses());
  return {
    bankLinking: plaidConfigured() && sealConfigured(),
    payouts: plaidConfigured() && sealConfigured() && chains.length > 0,
    env: plaidEnvName(),
    chains,
  };
}

/* ─── order access ─────────────────────────────────────────────────── */

type Row = Record<string, unknown>;

function num(v: unknown): number {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/**
 * Return URLs come from HMAC-signed partner orders, but we still only hand the
 * browser an http(s) absolute URL so a malformed value can't become a
 * javascript:/data: link on the confirmation step.
 */
function safeReturnUrl(v: unknown): string | null {
  const raw = str(v);
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString();
  } catch {
    return null;
  }
}


function toOrder(row: Row): CheckoutOrder {
  const usd = num(row['usd_amount']);
  const fee = num(row['fee_usd']);
  const bank = (row['bank_summary'] ?? null) as CheckoutOrder["bank"];
  const checks = Array.isArray(row['gate_checks']) ? (row['gate_checks'] as GateCheck[]) : [];
  return {
    id: String(row['id']),
    reference: str(row['external_reference']) ?? String(row['id']),
    direction: row['direction'] === "cashout" ? "cashout" : "topup",
    status: String(row['status']),
    asset: str(row['asset']),
    chain: str(row['chain']),
    assetAmount: row['asset_amount'] === null ? null : num(row['asset_amount']),
    usdAmount: usd,
    feeUsd: fee,
    // The wallet quotes the fee on top of the asset value, so usd_amount is
    // already the gross debit for a purchase; a sale pays out net of fee.
    totalUsd: row['direction'] === "cashout" ? Math.max(0, usd - fee) : usd,
    accountRef: str(row['account_ref']),
    customerName: str(row['merchant_name']),
    customerEmail: str(row['merchant_email']),
    customerPhone: str(
      ((row['payload'] ?? {}) as Record<string, unknown>)['customer_phone'] ??
        ((row['payload'] ?? {}) as Record<string, unknown>)['phone'],
    ),
    returnUrl: safeReturnUrl(
      ((row['payload'] ?? {}) as Record<string, unknown>)['return_url'] ??
        ((row['payload'] ?? {}) as Record<string, unknown>)['returnUrl'] ??
        ((row['payload'] ?? {}) as Record<string, unknown>)['redirect_url'],
    ),
    destinationAddress: str(row['destination_address']),


    depositAddress: str(row['deposit_address']),
    bank,
    gateChecks: checks,
    onchainTxid: str(row['onchain_txid']),
    savedBank: null,
    identity: { required: false, verified: true, known: false, emailHint: null },
    createdAt: String(row['created_at'] ?? new Date().toISOString()),
  };
}

const SELECT =
  "id, direction, status, merchant_name, merchant_email, payload, asset, chain, asset_amount, usd_amount, fee_usd, external_reference, account_ref, destination_address, deposit_address, onchain_txid, bank_summary, gate_checks, created_at, sealed_bank, status_history, api_client_id, customer_verified_at, customer_user_id";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function loadRow(reference: string): Promise<Row> {
  const db = await admin();
  const byRef = await db
    .from("crypto_transactions")
    .select(SELECT)
    .eq("external_reference", reference)
    .maybeSingle();
  let row = byRef.data as Row | null;
  if (!row && /^[0-9a-f-]{36}$/i.test(reference)) {
    const byId = await db.from("crypto_transactions").select(SELECT).eq("id", reference).maybeSingle();
    row = byId.data as Row | null;
  }
  if (!row) throw new Error("We couldn't find that order. Please start again from your wallet.");
  return row;
}

async function requireIdentity(row: Row) {
  const { assertIdentity } = await import("./customer.server");
  await assertIdentity(row);
}

/**
 * Checkout links alone must never change where a cash-out is paid. Linked
 * accounts manage banks only while signed in; once an order has a payout bank,
 * it can't be swapped from the checkout page.
 */
function assertCheckoutMayChooseBank(row: Row) {
  if (row['direction'] !== "cashout") return;
  if (row['customer_user_id'])
    throw new Error("This order pays your VectorPay account's default bank. Change banks from your dashboard at vector-pay.com/dashboard.");
  if (row['sealed_bank'])
    throw new Error("This order already has a payout bank. Contact VectorPay support to change it.");
}

export async function getOrder(reference: string): Promise<CheckoutOrder> {
  const row = await loadRow(reference);
  const order = toOrder(row);
  const { identityState } = await import("./customer.server");
  order.identity = await identityState(row);
  if (!order.identity.verified) {
    // Nothing personal until the customer proves who they are.
    order.customerName = null;
    order.customerEmail = null;
  } else if (order.direction === "cashout" && !row['sealed_bank']) {
    const { findSavedBank, viewOf } = await import("./saved-banks.server");
    order.savedBank = viewOf(await findSavedBank(str(row['api_client_id']), str(row['account_ref']), str(row['merchant_email'])));
  }
  return order;
}

type TxStatus = Database["public"]["Enums"]["crypto_tx_status"];

async function appendStatus(
  id: string,
  history: unknown,
  status: TxStatus,
  note: string,
  extra: Record<string, unknown>,
) {
  const prev = Array.isArray(history) ? history : [];
  const db = await admin();
  const { error } = await db
    .from("crypto_transactions")
    .update({
      status,
      status_history: [...prev, { status, note, at: new Date().toISOString(), source: "checkout" }],
      ...extra,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  const { emailOrderUpdate } = await import("@/lib/email-templates/order-emails.server");
  await emailOrderUpdate(id, status);
}

/* ─── bank linking ─────────────────────────────────────────────────── */

export async function startBankLink(reference: string, redirectUri?: string) {
  const linkRow = await loadRow(reference);
  await requireIdentity(linkRow);
  assertCheckoutMayChooseBank(linkRow);
  const order = await getOrder(reference);
  const r = await createLinkToken(`vp_${order.id}`, redirectUri, {
    phone: order.customerPhone,
    email: order.customerEmail,
  });
  return { linkToken: r.link_token, expiration: r.expiration };
}

/** Exchanges the public token, pulls auth/identity, and seals the ACH numbers. */
export async function verifyBank(publicToken: string, accountId?: string): Promise<BankSummary> {
  const { access_token: accessToken, item_id: itemId } = await exchangePublicToken(publicToken);
  const auth = await authGet(accessToken);

  const ach = accountId
    ? auth.numbers.ach.find((n) => n.account_id === accountId)
    : auth.numbers.ach[0];
  if (!ach) {
    throw new Error(
      "That account can't be used for ACH. Pick a US checking or savings account and try again.",
    );
  }
  const account = auth.accounts.find((a) => a.account_id === ach.account_id);
  const subtype = (account?.subtype ?? "").toLowerCase();
  if (subtype && !["checking", "savings"].includes(subtype)) {
    throw new Error("Only checking or savings accounts can be used. Please pick another account.");
  }

  const [holderNames, institution] = await Promise.all([
    identityGet(accessToken, ach.account_id),
    institutionName(auth.item.institution_id),
  ]);

  const sealed: SealedBank = {
    accessToken,
    itemId,
    accountId: ach.account_id,
    account: ach.account,
    routing: ach.routing,
    institution,
    accountName: account?.official_name || account?.name || "Bank account",
    mask: account?.mask || ach.account.slice(-4),
    subtype: subtype || "checking",
    holderNames,
  };

  return {
    institution,
    accountName: sealed.accountName,
    mask: sealed.mask,
    subtype: sealed.subtype,
    routingLast4: ach.routing.slice(-4),
    availableBalance: account?.balances?.available ?? account?.balances?.current ?? null,
    currency: account?.balances?.iso_currency_code || "USD",
    holderNames,
    sealedRef: seal(sealed),
    linkedAt: Date.now(),
  };
}

function nameMatch(holderNames: string[], customer: string | null): boolean {
  if (!customer || holderNames.length === 0) return false;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const c = norm(customer);
  if (!c) return false;
  return holderNames.some((h) => {
    const n = norm(h);
    return n.includes(c) || c.includes(n);
  });
}

/* ─── authorize (buy side) ─────────────────────────────────────────── */

export async function authorizeDebit(input: {
  reference: string;
  sealedRef: string;
  acceptedDisclaimers: string[];
}): Promise<AuthorizeResult> {
  const row = await loadRow(input.reference);
  await requireIdentity(row);
  const order = toOrder(row);
  if (order.direction !== "topup") throw new Error("This order isn't a bank-funded purchase.");
  if (["debit_submitted", "settled", "completed", "paid"].includes(order.status)) {
    return { order, checks: order.gateChecks, riskDecision: "allow" };
  }

  let bank: SealedBank;
  try {
    bank = unseal<SealedBank>(input.sealedRef);
  } catch {
    throw new Error("Your bank link expired. Please link the account again.");
  }

  const total = order.totalUsd;
  const checks: GateCheck[] = [
    {
      id: "account_type",
      label: "ACH-debitable account",
      status: ["checking", "savings"].includes(bank.subtype) ? "pass" : "warn",
      detail: `${bank.subtype || "unknown"} •••• ${bank.mask}, routing •••• ${bank.routing.slice(-4)}`,
    },
  ];

  // Fresh balance at authorization time, never the link-time snapshot.
  let available: number | null = null;
  try {
    const b = await balanceGet(bank.accessToken, bank.accountId);
    const a = b.accounts.find((x) => x.account_id === bank.accountId);
    available = a?.balances?.available ?? a?.balances?.current ?? null;
  } catch {
    available = null;
  }
  const needed = total + BALANCE_BUFFER_USD;
  if (available === null) {
    checks.push({
      id: "balance",
      label: "Sufficient funds",
      status: "warn",
      detail: "Your bank didn't return a live balance. This order goes to manual review.",
    });
  } else if (available < needed) {
    checks.push({
      id: "balance",
      label: "Sufficient funds",
      status: "fail",
      detail: `Available balance is below the $${needed.toFixed(2)} required (order + $${BALANCE_BUFFER_USD} buffer).`,
    });
  } else {
    checks.push({
      id: "balance",
      label: "Sufficient funds",
      status: "pass",
      detail: `Live balance covers the $${total.toFixed(2)} debit plus buffer.`,
    });
  }

  const matched = nameMatch(bank.holderNames, order.customerName);
  checks.push({
    id: "identity",
    label: "Account ownership",
    status: bank.holderNames.length === 0 ? "warn" : matched ? "pass" : "warn",
    detail:
      bank.holderNames.length === 0
        ? "Your bank didn't share an account holder name. Manual name match required."
        : matched
          ? `Held by ${bank.holderNames.join(", ")}.`
          : `Account holder (${bank.holderNames.join(", ")}) doesn't match the order name. Manual review required.`,
  });

  const signal = await signalEvaluate({
    accessToken: bank.accessToken,
    accountId: bank.accountId,
    clientTransactionId: randomUUID().replace(/-/g, "").slice(0, 32),
    amount: total,
  });
  const risk: RiskDecision = signal.decision;
  checks.push({
    id: "signal",
    label: "ACH return risk",
    status: risk === "allow" ? "pass" : risk === "decline" ? "fail" : "warn",
    detail:
      risk === "unavailable"
        ? "Risk scoring unavailable — this order goes to manual review."
        : `Risk decision: ${risk}${
            signal.scoreCustomerInitiated !== null
              ? ` (score ${signal.scoreCustomerInitiated})`
              : ""
          }.`,
  });

  checks.push({
    id: "disclaimers",
    label: "ACH authorization accepted",
    status: input.acceptedDisclaimers.length > 0 ? "pass" : "fail",
    detail: `${input.acceptedDisclaimers.length} acknowledgements recorded.`,
  });

  const failed = checks.filter((c) => c.status === "fail");
  const bankSummary = {
    institution: bank.institution,
    mask: bank.mask,
    subtype: bank.subtype,
    routingLast4: bank.routing.slice(-4),
    holderNames: bank.holderNames,
  };

  if (failed.length > 0) {
    await appendStatus(order.id, row['status_history'], "failed", "Verification gate failed", {
      gate_checks: checks,
      bank_summary: bankSummary,
      risk_decision: risk,
      bank_verified_at: new Date().toISOString(),
    });
    throw new Error(failed.map((f) => f.detail).join(" "));
  }

  const anyWarn = checks.some((c) => c.status === "warn");
  const nextStatus: TxStatus = anyWarn ? "verifying" : "debit_submitted";
  await appendStatus(
    order.id,
    row['status_history'],
    nextStatus,
    anyWarn ? "Bank verified — queued for manual review" : "Bank verified — ACH debit authorized",
    {
      gate_checks: checks,
      bank_summary: bankSummary,
      risk_decision: risk,
      sealed_bank: seal({
        orderId: order.id,
        reference: order.reference,
        accessToken: bank.accessToken,
        itemId: bank.itemId,
        accountId: bank.accountId,
        account: bank.account,
        routing: bank.routing,
        holderNames: bank.holderNames,
        amount: total,
        signal,
        acceptedDisclaimers: input.acceptedDisclaimers,
        acceptedAt: Date.now(),
      }),
      bank_verified_at: new Date().toISOString(),
      authorized_at: new Date().toISOString(),
      accepted_disclaimers: input.acceptedDisclaimers,
    },
  );

  const updated = await getOrder(order.reference);
  return { order: updated, checks, riskDecision: risk };
}

/* ─── authorize (sell side) ────────────────────────────────────────── */

export async function authorizePayout(input: {
  reference: string;
  sealedRef: string;
  acceptedDisclaimers: string[];
}): Promise<AuthorizeResult> {
  const row = await loadRow(input.reference);
  await requireIdentity(row);
  assertCheckoutMayChooseBank(row);
  let bank: SealedBank;
  try {
    bank = unseal<SealedBank>(input.sealedRef);
  } catch {
    throw new Error("Your bank link expired. Please link the account again.");
  }
  const result = await payoutWithBank(row, bank, input.acceptedDisclaimers, "Payout bank verified");
  // Remember this account so the customer's next cash-out skips Plaid.
  const clientId = str(row['api_client_id']);
  const accountRef = str(row['account_ref']);
  if (clientId && accountRef) {
    const { saveBank } = await import("./saved-banks.server");
    await saveBank({
      apiClientId: clientId,
      accountRef,
      institution: bank.institution,
      mask: bank.mask,
      subtype: bank.subtype,
      routingLast4: bank.routing.slice(-4),
      holderNames: bank.holderNames,
      sealedBank: seal(bank),
      email: str(row['merchant_email']),
    });
  }
  return result;
}

/** Customer confirms "send to my saved account ending in ZZZ" — no Plaid round-trip. */
export async function authorizeSavedPayout(input: {
  reference: string;
  acceptedDisclaimers: string[];
  note?: string;
  /** Set only by the deposit verifier (server-side), never from the checkout page. */
  internal?: boolean;
}): Promise<AuthorizeResult> {
  const row = await loadRow(input.reference);
  if (!input.internal) {
    await requireIdentity(row);
    assertCheckoutMayChooseBank(row);
  }
  const { findSavedBank, touchSavedBank } = await import("./saved-banks.server");
  const saved = await findSavedBank(str(row['api_client_id']), str(row['account_ref']), str(row['merchant_email']));
  if (!saved) throw new Error("We don't have a saved payout account for you. Please connect your bank.");
  const bank = unseal<SealedBank>(saved.sealed_bank);
  const result = await payoutWithBank(
    row,
    bank,
    input.acceptedDisclaimers,
    input.note ?? "Saved payout bank confirmed",
  );
  await touchSavedBank(saved.id);
  return result;
}

async function payoutWithBank(
  row: Row,
  bank: SealedBank,
  acceptedDisclaimers: string[],
  note: string,
): Promise<AuthorizeResult> {
  const order = toOrder(row);
  if (order.direction !== "cashout") throw new Error("This order isn't a payout.");
  if (["paying", "paid", "completed"].includes(order.status) && row['sealed_bank']) {
    return { order, checks: order.gateChecks, riskDecision: "unavailable" };
  }
  const input = { acceptedDisclaimers };


  const chain = (order.chain ?? order.asset ?? "").toLowerCase();
  const address = (await depositAddresses())[chain];
  if (!address) {
    throw new Error(
      `Payouts aren't open for ${order.asset ?? "this asset"} yet. Please contact the trade desk.`,
    );
  }

  const matched = nameMatch(bank.holderNames, order.customerName);
  const checks: GateCheck[] = [
    {
      id: "account_type",
      label: "ACH-creditable account",
      status: ["checking", "savings"].includes(bank.subtype) ? "pass" : "warn",
      detail: `${bank.subtype || "unknown"} •••• ${bank.mask}, routing •••• ${bank.routing.slice(-4)}`,
    },
    {
      id: "identity",
      label: "Account ownership",
      // Name check is advisory only — Plaid Identity isn't enabled on our
      // account, so holder names are usually unavailable. Never blocks payout.
      status: bank.holderNames.length === 0 ? "warn" : matched ? "pass" : "warn",
      detail:
        bank.holderNames.length === 0
          ? "Your bank didn't share an account holder name. Payout proceeds without a name check."
          : matched
            ? `Held by ${bank.holderNames.join(", ")}.`
            : `Account holder (${bank.holderNames.join(", ")}) doesn't match the order name. Proceeding without a name match.`,
    },
    {
      id: "disclaimers",
      label: "Authorizations accepted",
      status: input.acceptedDisclaimers.length > 0 ? "pass" : "fail",
      detail: `${input.acceptedDisclaimers.length} acknowledgements recorded.`,
    },
    {
      id: "settlement",
      label: "Deposit address issued",
      status: "pass",
      detail: `Send ${order.assetAmount ?? ""} ${order.asset ?? ""} on ${chain.toUpperCase()} only.`,
    },
  ];

  const bankSummary = {
    institution: bank.institution,
    mask: bank.mask,
    subtype: bank.subtype,
    routingLast4: bank.routing.slice(-4),
    holderNames: bank.holderNames,
  };
  const failed = checks.filter((c) => c.status === "fail");
  if (failed.length > 0) {
    await appendStatus(order.id, row['status_history'], "failed", "Payout gate failed", {
      gate_checks: checks,
      bank_summary: bankSummary,
      bank_verified_at: new Date().toISOString(),
    });
    throw new Error(failed.map((f) => f.detail).join(" "));
  }

  // Never move an order backwards: if deposits already arrived, keep its status
  // and let the deposit verifier advance it to "paying" now that a bank exists.
  const keepStatus = order.status === "confirming" ? "confirming" : "awaiting_deposit";
  await appendStatus(
    order.id,
    row['status_history'],
    keepStatus,
    `${note} — ${keepStatus === "confirming" ? "deposit already received" : "awaiting customer deposit"}`,
    {
      gate_checks: checks,
      bank_summary: bankSummary,
      deposit_address: address,
      sealed_bank: seal({
        orderId: order.id,
        reference: order.reference,
        direction: "payout",
        accessToken: bank.accessToken,
        itemId: bank.itemId,
        accountId: bank.accountId,
        account: bank.account,
        routing: bank.routing,
        holderNames: bank.holderNames,
        netUsd: order.totalUsd,
        depositAddress: address,
        acceptedDisclaimers: input.acceptedDisclaimers,
        acceptedAt: Date.now(),
      }),
      bank_verified_at: new Date().toISOString(),
      authorized_at: new Date().toISOString(),
      accepted_disclaimers: input.acceptedDisclaimers,
    },
  );

  try {
    const { verifyCashoutOrder } = await import("@/lib/cashout/verify.server");
    await verifyCashoutOrder(order.id);
  } catch (e) {
    console.error("[cashout] re-verify after bank link failed", e);
  }

  const updated = await getOrder(order.reference);
  return { order: updated, checks, riskDecision: "unavailable" };
}

/** Customer reports the on-chain transfer so treasury can match it to the order. */
export async function reportDeposit(input: {
  reference: string;
  txid: string;
}): Promise<CheckoutOrder> {
  const row = await loadRow(input.reference);
  await requireIdentity(row);
  const order = toOrder(row);
  if (order.direction !== "cashout") throw new Error("This order isn't a payout.");
  await appendStatus(order.id, row['status_history'], "confirming", "Customer reported deposit", {
    onchain_txid: input.txid,
  });
  return getOrder(order.reference);
}

/**
 * Signed-in account cash-out (TSD sweep): attach the account's default bank.
 * Server-only; the caller has already verified the order belongs to `userId`.
 */
export async function attachAccountBank(reference: string, userId: string): Promise<AuthorizeResult> {
  const row = await loadRow(reference);
  if (row['customer_user_id'] !== userId) throw new Error("This cash-out isn't on your account.");
  const { defaultBankFor } = await import("@/lib/account/links.server");
  const saved = await defaultBankFor(userId);
  if (!saved) throw new Error("Link a payout bank on your account first.");
  const bank = unseal<SealedBank>(saved.sealed_bank);
  return payoutWithBank(
    row,
    bank,
    ["Customer signed in to VectorPay and authorized this TSD cash-out to their default payout bank."],
    "Account default payout bank",
  );
}
