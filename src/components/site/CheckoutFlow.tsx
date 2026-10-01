import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/site/PageHeader";
import { openPlaidLink } from "@/lib/plaid/plaid-link";
import {
  authorizeCheckout,
  authorizeSavedCheckout,
  createCheckoutLinkToken,
  getCheckoutOrder,
  getCheckoutStatus,
  reportCheckoutDeposit,
  verifyCheckoutBank,
} from "@/lib/plaid/checkout.functions";
import type { BankSummary, CheckoutOrder, GateCheck } from "@/lib/plaid/types";

const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

const DEBIT_DISCLAIMERS = [
  "I authorize VectorPay LLC to initiate a one-time ACH debit from the bank account I linked for the total shown above.",
  "I confirm I am the owner of this bank account and the funds are mine.",
  "I understand digital asset transactions are final and cannot be reversed once delivered.",
];

const PAYOUT_DISCLAIMERS = [
  "I authorize VectorPay LLC to send an ACH credit to the bank account I linked.",
  "I confirm this bank account is held in my own name.",
  "I understand the payout is sent only after the transfer is confirmed on-chain.",
];

type Phase = "loading" | "review" | "bank" | "confirm" | "done" | "deposit";

export function CheckoutFlow({ reference }: { reference: string | null }) {
  const loadOrder = useServerFn(getCheckoutOrder);
  const loadStatus = useServerFn(getCheckoutStatus);
  const linkToken = useServerFn(createCheckoutLinkToken);
  const verifyBank = useServerFn(verifyCheckoutBank);
  const authorize = useServerFn(authorizeCheckout);
  const authorizeSaved = useServerFn(authorizeSavedCheckout);
  const [useSaved, setUseSaved] = useState(true);
  const reportDeposit = useServerFn(reportCheckoutDeposit);

  const [order, setOrder] = useState<CheckoutOrder | null>(null);
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [bank, setBank] = useState<BankSummary | null>(null);
  const [checks, setChecks] = useState<GateCheck[]>([]);
  const [accepted, setAccepted] = useState<boolean[]>([]);
  const [txid, setTxid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returnSeconds, setReturnSeconds] = useState(6);


  const disclaimers = useMemo(
    () => (order?.direction === "cashout" ? PAYOUT_DISCLAIMERS : DEBIT_DISCLAIMERS),
    [order?.direction],
  );

  useEffect(() => {
    setAccepted(disclaimers.map(() => false));
  }, [disclaimers]);

  const refresh = useCallback(async () => {
    if (!reference) {
      setPhase("review");
      return;
    }
    try {
      const [o, s] = await Promise.all([
        loadOrder({ data: { reference } }),
        loadStatus({}),
      ]);
      setOrder(o);
      setAvailable(o.direction === "cashout" ? s.payouts : s.bankLinking);
      setChecks(o.gateChecks);
      if (["debit_submitted", "settled", "completed", "paid", "paying"].includes(o.status)) {
        setPhase("done");
      } else if (o.direction === "cashout" && o.savedBank && !o.bank) {
        setPhase("review");
      } else if (o.status === "awaiting_deposit" || o.status === "confirming") {
        setPhase(o.direction === "cashout" && !o.bank ? "review" : "done");
      } else {
        setPhase("review");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't load that order.");
      setPhase("review");
    }
  }, [reference, loadOrder, loadStatus]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Once the order is authorized, hand the customer back to the wallet's own
  // confirmation page. The countdown leaves time to read the receipt first.
  const returnUrl = phase === "done" ? (order?.returnUrl ?? null) : null;
  useEffect(() => {
    if (!returnUrl) return;
    setReturnSeconds(6);
    const tick = window.setInterval(() => {
      setReturnSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    const jump = window.setTimeout(() => {
      window.location.assign(returnUrl);
    }, 6000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(jump);
    };
  }, [returnUrl]);


  async function connectBank() {
    if (!reference) return;
    setBusy(true);
    setError(null);
    try {
      const { linkToken: token } = await linkToken({
        data: { reference, redirectUri: `${window.location.origin}/checkout` },
      });
      const outcome = await openPlaidLink(token);
      const summary = await verifyBank({
        data: outcome.accountId
          ? { publicToken: outcome.publicToken, accountId: outcome.accountId }
          : { publicToken: outcome.publicToken },
      });
      setBank(summary);
      setPhase("confirm");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bank verification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!reference || !bank) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authorize({
        data: {
          reference,
          sealedRef: bank.sealedRef,
          acceptedDisclaimers: disclaimers.filter((_, i) => accepted[i]),
        },
      });
      setOrder(result.order);
      setChecks(result.checks);
      setPhase(result.order.direction === "cashout" ? "done" : "done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't authorize this order.");
    } finally {
      setBusy(false);
    }
  }

  async function submitSaved() {
    if (!reference) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authorizeSaved({
        data: { reference, acceptedDisclaimers: disclaimers.filter((_, i) => accepted[i]) },
      });
      setOrder(result.order);
      setChecks(result.checks);
      const s = result.order.status;
      setPhase(s ? "done" : "done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't use your saved account.");
    } finally {
      setBusy(false);
    }
  }

  async function submitTxid() {
    if (!reference) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await reportDeposit({ data: { reference, txid: txid.trim() } });
      setOrder(updated);
      setPhase("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't record that transaction.");
    } finally {
      setBusy(false);
    }
  }

  const allAccepted = accepted.length > 0 && accepted.every(Boolean);
  const isSell = order?.direction === "cashout";

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-lg font-semibold text-foreground">Order summary</h2>
        <dl className="mt-5 space-y-3 text-sm">
          <Row label="Reference" value={order?.reference ?? reference ?? "—"} />
          <Row
            label="Type"
            value={order ? (isSell ? "Sell — bank payout" : "Purchase — bank debit") : "—"}
          />
          {order?.asset ? (
            <Row
              label="Asset"
              value={`${order.assetAmount ?? ""} ${order.asset}${order.chain ? ` (${order.chain.toUpperCase()})` : ""}`.trim()}
            />
          ) : null}
          {order ? (
            <Row
              label={isSell ? "Sale value" : "Asset value"}
              value={usd(isSell ? order.usdAmount : Math.max(0, order.usdAmount - order.feeUsd))}
            />
          ) : null}
          {order ? <Row label="Fee" value={usd(order.feeUsd)} /> : null}
          {order ? (
            <Row label={isSell ? "You receive" : "Total debit"} value={usd(order.totalUsd)} />
          ) : null}
          {order?.customerName ? (
            <Row
              label="Customer"
              value={[order.customerName, order.customerEmail, order.customerPhone]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : null}
          {order ? <Row label="Status" value={statusLabel(order.status)} /> : null}

        </dl>
      </Card>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {!reference ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            This link is missing its order reference. Please return to your wallet and start the
            order again.
          </p>
        </Card>
      ) : null}

      {reference && phase === "review" && order && isSell && order.savedBank && useSaved ? (
        <Card>
          <h3 className="text-sm font-semibold text-foreground">Where should we send your money?</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Send {usd(order.totalUsd)} to your{" "}
            <span className="font-medium text-foreground">
              {order.savedBank.institution ?? "bank"} {order.savedBank.subtype ?? "account"} ending in{" "}
              {order.savedBank.mask}
            </span>
            ?
          </p>
          <ul className="mt-5 space-y-3">
            {disclaimers.map((text, i) => (
              <li key={text} className="flex gap-3 text-sm">
                <input
                  id={`saved-disclaimer-${i}`}
                  type="checkbox"
                  checked={accepted[i] ?? false}
                  onChange={(e) =>
                    setAccepted((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))
                  }
                  className="mt-1 h-4 w-4 shrink-0 rounded border-border"
                />
                <label htmlFor={`saved-disclaimer-${i}`} className="text-muted-foreground">
                  {text}
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={submitSaved}
            disabled={busy || !allAccepted}
            className="bg-gradient-primary mt-6 inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background disabled:opacity-60"
          >
            {busy ? "Confirming…" : `Send to account ending in ${order.savedBank.mask}`}
          </button>
          <button
            type="button"
            onClick={() => setUseSaved(false)}
            className="mt-3 w-full text-center text-sm text-muted-foreground underline hover:text-foreground"
          >
            Use a different bank account
          </button>
        </Card>
      ) : null}

      {reference && phase === "review" && order && !(isSell && order.savedBank && useSaved) ? (
        <Card>
          <h3 className="text-sm font-semibold text-foreground">
            {isSell ? "Verify your payout account" : "Verify your bank account"}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {isSell
              ? "Connect the checking or savings account that should receive your funds. Your credentials go directly to your bank — VectorPay never sees them."
              : "Connect the checking or savings account funding this purchase. Your credentials go directly to your bank — VectorPay never sees them."}
          </p>
          <button
            type="button"
            onClick={connectBank}
            disabled={busy || !available}
            className="bg-gradient-primary mt-5 inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background disabled:opacity-60"
          >
            {busy ? "Opening your bank…" : "Connect bank account"}
          </button>
          {!available ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Bank verification is being enabled for this account type. Your wallet provider will
              keep you updated on this order.
            </p>
          ) : null}
        </Card>
      ) : null}

      {phase === "confirm" && bank ? (
        <Card>
          <h3 className="text-sm font-semibold text-foreground">Confirm and authorize</h3>
          <dl className="mt-4 space-y-3 text-sm">
            <Row label="Bank" value={bank.institution ?? bank.accountName} />
            <Row label="Account" value={`${bank.subtype} •••• ${bank.mask}`} />
            <Row label="Routing" value={`•••• ${bank.routingLast4}`} />
            {bank.holderNames.length ? (
              <Row label="Account holder" value={bank.holderNames.join(", ")} />
            ) : null}
          </dl>

          <ul className="mt-6 space-y-3">
            {disclaimers.map((text, i) => (
              <li key={text} className="flex gap-3 text-sm">
                <input
                  id={`disclaimer-${i}`}
                  type="checkbox"
                  checked={accepted[i] ?? false}
                  onChange={(e) =>
                    setAccepted((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))
                  }
                  className="mt-1 h-4 w-4 shrink-0 rounded border-border"
                />
                <label htmlFor={`disclaimer-${i}`} className="text-muted-foreground">
                  {text}
                </label>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={submit}
            disabled={busy || !allAccepted}
            className="bg-gradient-primary mt-6 inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background disabled:opacity-60"
          >
            {busy
              ? "Authorizing…"
              : isSell
                ? "Authorize payout"
                : `Authorize ${order ? usd(order.totalUsd) : ""} debit`}
          </button>
        </Card>
      ) : null}

      {phase === "deposit" && order ? (
        <Card>
          <h3 className="text-sm font-semibold text-foreground">Send your {order.asset}</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Send exactly {order.assetAmount ?? ""} {order.asset} on the{" "}
            {(order.chain ?? "").toUpperCase()} network to the address below. Funds sent on another
            network cannot be recovered.
          </p>
          <p className="mt-4 rounded-md border border-border bg-muted/40 p-3 font-mono text-xs break-all text-foreground">
            {order.depositAddress ?? "—"}
          </p>
          <label htmlFor="txid" className="mt-6 block text-sm font-medium text-foreground">
            Transaction ID
          </label>
          <input
            id="txid"
            value={txid}
            onChange={(e) => setTxid(e.target.value)}
            placeholder="Paste the transaction hash"
            className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
          />
          <button
            type="button"
            onClick={submitTxid}
            disabled={busy || txid.trim().length < 8}
            className="bg-gradient-primary mt-4 inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background disabled:opacity-60"
          >
            {busy ? "Recording…" : "I've sent it"}
          </button>
        </Card>
      ) : null}

      {phase === "done" && order ? (
        <Card>
          <h3 className="text-sm font-semibold text-foreground">
            {isSell ? "Payout in progress" : "Payment authorized"}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {isSell
              ? "Your payout bank is set. Your wallet sends the coins and its transfer proof straight to us — there is nothing else to enter here. We match it on-chain automatically and send your ACH credit once it clears, typically within 1–3 business days."
              : order.status === "verifying"
                ? "Your bank is verified and this order is queued for a short manual review. You'll be updated as soon as it clears."
                : "Your ACH debit has been submitted. Your order settles once the funds clear, typically within 1–3 business days."}
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            Reference <span className="font-medium text-foreground">{order.reference}</span>
          </p>
          {order.returnUrl ? (
            <>
              <a
                href={order.returnUrl}
                className="bg-gradient-primary mt-6 inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background"
              >
                Return to your wallet
              </a>
              <p className="mt-3 text-xs text-muted-foreground">
                {returnSeconds > 0
                  ? `Taking you back to your order confirmation in ${returnSeconds}s…`
                  : "Taking you back to your order confirmation…"}
              </p>
            </>
          ) : null}
        </Card>
      ) : null}


      {checks.length ? (
        <Card>
          <h3 className="text-sm font-semibold text-foreground">Verification results</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {checks.map((c) => (
              <li key={c.id} className="flex gap-3">
                <span
                  aria-hidden
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                    c.status === "pass"
                      ? "bg-accent"
                      : c.status === "warn"
                        ? "bg-muted-foreground"
                        : "bg-destructive"
                  }`}
                />
                <span>
                  <span className="font-medium text-foreground">{c.label}</span>
                  <span className="block text-muted-foreground">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <p className="text-xs text-muted-foreground">
        VectorPay LLC is a FinCEN-registered Money Services Business. Bank connections are handled
        by Plaid; VectorPay never receives your online banking credentials, and your full account
        number is stored encrypted. Never share your credentials with anyone.
      </p>
    </div>
  );
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    pending: "Pending",
    verifying: "In review",
    debit_submitted: "Debit submitted",
    settled: "Settled",
    returned: "Returned",
    completed: "Completed",
    failed: "Failed",
    cancelled: "Cancelled",
    awaiting_deposit: "Awaiting deposit",
    confirming: "Confirming transfer",
    paying: "Payout sending",
    paid: "Paid",
  };
  return map[status] ?? status;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border pb-3 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}
