// TSD sweep cash-out. The recovery phrase is used only in this browser tab to
// sign one transfer; it is never sent to VectorPay. This route loads no
// third-party scripts (see NO_THIRD_PARTY in __root.tsx).
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/site/PageHeader";
import { Scanner } from "@/components/site/VaultXpubLink";
import { getTsdSweepStatus, prepareTsdSweep, submitTsdSweep } from "@/lib/cashout/sweep.functions";
import {
  buildSweepTx, deriveTxcKey, isValidMnemonic, signSweepTx, signTxcMessage, sweepProofMessage, tsdUnits,
} from "@/lib/cashout/sweep-tx";

export const Route = createFileRoute("/_authenticated/cash-out")({
  // The recovery phrase is typed on this page: it must never be framed by
  // another page (a same-origin iframe would be fully scriptable).
  headers: () => ({
    "x-frame-options": "DENY",
    "content-security-policy": "frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
  }),
  head: () => ({
    meta: [
      { title: "Cash out TSD — VectorPay" },
      { name: "description", content: "Turn your TSD balance into a bank deposit in one step." },
      { property: "og:title", content: "Cash out TSD — VectorPay" },
      { property: "og:description", content: "Turn your TSD balance into a bank deposit in one step." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CashOut,
});

type Plan = Awaited<ReturnType<typeof prepareTsdSweep>>;
type Done = Awaited<ReturnType<typeof submitTsdSweep>>;

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const btn = "bg-gradient-primary inline-flex h-11 items-center justify-center rounded-md px-5 text-sm font-semibold text-background disabled:opacity-60";
const ghost = "inline-flex h-10 items-center rounded-md border border-border px-4 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60";
const short = (s: string) => `${s.slice(0, 8)}…${s.slice(-6)}`;

const STATUS: Record<string, string> = {
  pending: "Sending your TSD", awaiting_deposit: "Waiting for the network", confirming: "Confirming on the network",
  review: "Quick review in progress", paying: "Payout on its way to your bank", paid: "Paid", completed: "Complete", failed: "Didn't go through", cancelled: "Cancelled",
};

function CashOut() {
  const prepare = useServerFn(prepareTsdSweep);
  const submit = useServerFn(submitTsdSweep);
  const status = useServerFn(getTsdSweepStatus);

  const words = useRef<HTMLTextAreaElement>(null);
  const [scan, setScan] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState<"" | "check" | "send">("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const [state, setState] = useState("pending");

  const wipe = () => {
    if (words.current) words.current.value = "";
  };
  useEffect(() => wipe, []);

  useEffect(() => {
    if (!done) return;
    let stop = false;
    const tick = async () => {
      try {
        const s = await status({ data: { reference: done.reference } });
        if (!stop) setState(s.status);
        if (["paying", "paid", "completed", "failed", "cancelled"].includes(s.status)) return;
      } catch {
        /* retry */
      }
      if (!stop) setTimeout(tick, 20000);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [done, status]);

  async function check() {
    setErr("");
    const phrase = words.current?.value ?? "";
    if (!isValidMnemonic(phrase)) return setErr("Those words aren't a valid recovery phrase. Check spelling and order.");
    setBusy("check");
    let k: ReturnType<typeof deriveTxcKey> | null = null;
    try {
      k = deriveTxcKey(phrase);
      setPlan(await prepare({ data: { address: k.address } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      k?.privateKey.fill(0); // best-effort; JavaScript can't guarantee zeroing
      setBusy("");
    }
  }

  async function send() {
    if (!plan) return;
    setErr("");
    setBusy("send");
    let key: Uint8Array | null = null;
    try {
      const k = deriveTxcKey(words.current?.value ?? "");
      key = k.privateKey;
      if (k.address !== plan.address) throw new Error("The recovery phrase changed. Please check your balance again.");
      const { tx } = buildSweepTx({
        utxos: plan.utxos, from: plan.address, deposit: plan.deposit, units: tsdUnits(plan.tsd), feeRateSatPerByte: plan.feeRateSatPerByte,
      });
      const signed = signSweepTx(tx, key);
      const proofSignature = signTxcMessage(key, sweepProofMessage(plan.reference, plan.address, plan.deposit, signed.txid));
      key.fill(0);
      key = null;
      wipe();
      setDone(await submit({ data: { reference: plan.reference, from: plan.address, tsd: plan.tsd, signedHex: signed.hex, proofSignature } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      key?.fill(0);
      setBusy("");
    }
  }

  const tsd = plan ? Number(plan.tsd) : 0;

  return (
    <section className="bg-background pt-28 pb-16">
      <div className="container mx-auto max-w-xl space-y-6 px-4">
        <div>
          <a href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground">← Back to my account</a>
          <h1 className="mt-2 text-3xl font-bold text-foreground">Cash out TSD</h1>
          <p className="mt-1 text-muted-foreground">Send your whole TSD balance to VectorPay and get paid by bank transfer.</p>
        </div>

        {done ? (
          <Card>
            <h2 className="text-xl font-semibold text-foreground">{STATUS[state] ?? "Processing"}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <Row k="Payout" v={usd(done.payout)} />
              <Row k="To" v={`${done.bank.institution ?? "Bank"} ending in ${done.bank.mask}`} />
              <Row k="Fee" v={done.fee ? usd(done.fee) : "Free"} />
              <Row k="Reference" v={done.reference} />
              <Row k="Network transfer" v={short(done.txid)} />
            </dl>
            {done.bankPending ? (
              <p className="mt-4 text-sm text-gold">
                Your transfer went through. We're finishing the bank link on our side — your payout is pending and
                we'll email you as soon as it's on its way.
              </p>
            ) : done.review ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Because of the amount, a teammate gives it a final look before the payout goes out — usually same day.
                We'll email you as it moves along.
              </p>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                We'll email you as it moves along. You can close this page — the order is also on your account.
              </p>
            )}
          </Card>
        ) : (
          <>
            <Card>
              <div className="rounded-md border border-accent/40 bg-accent/10 p-3 text-sm text-foreground">
                <strong>Your recovery phrase stays on this device.</strong> It's used here only to sign this one transfer and is
                never sent to or stored by VectorPay. Close this tab when you're done.
              </div>
              <label className="mt-4 block text-sm font-medium text-foreground" htmlFor="seed">Recovery phrase (12 or 24 words)</label>
              <textarea
                id="seed"
                ref={words}
                rows={3}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={!!plan}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40"
                placeholder="word1 word2 word3 …"
              />
              {scan && (
                <Scanner
                  hint="Point the camera at your recovery phrase QR code."
                  onClose={() => setScan(false)}
                  onDone={(t) => {
                    if (words.current) words.current.value = t;
                    setScan(false);
                  }}
                />
              )}
              {!plan && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={check} disabled={!!busy} className={btn}>{busy === "check" ? "Checking balance…" : "Check my TSD balance"}</button>
                  {!scan && <button onClick={() => setScan(true)} className={ghost}>Scan QR code</button>}
                </div>
              )}
            </Card>

            {plan && (
              <Card>
                {tsd <= 0 ? (
                  <>
                    <p className="text-foreground">No TSD found on <span className="font-mono">{short(plan.address)}</span>.</p>
                    <p className="mt-1 text-sm text-muted-foreground">This checks your wallet's main TSD address. If your TSD is somewhere else, contact support.</p>
                    <button onClick={() => { setPlan(null); wipe(); }} className={`${ghost} mt-4`}>Try different words</button>
                  </>
                ) : (
                  <>
                    <dl className="space-y-2 text-sm">
                      <Row k="Wallet" v={short(plan.address)} />
                      <Row k="TSD to send" v={`${tsd.toLocaleString(undefined, { maximumFractionDigits: 8 })} TSD`} />
                      <Row k="Fee" v={plan.quote.free ? "Free — your free cash-out this week" : `${usd(plan.quote.fee)} — you've already used this week's free cash-out`} />
                      <Row k="You get" v={<strong>{usd(plan.quote.payout)}</strong>} />
                      <Row k="Paid to" v={`${plan.bank.institution ?? "Bank"} ending in ${plan.bank.mask}`} />
                    </dl>
                    <p className="mt-3 text-xs text-muted-foreground">
                      One free bank payout per week (Sunday–Saturday). Extra payouts that week cost $5, taken out of the payout.
                      A tiny TEXITcoin network fee is paid from your wallet.
                    </p>
                    <label className="mt-4 flex items-start gap-2 text-sm text-foreground">
                      <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />
                      I authorize VectorPay to receive my full TSD balance and send {usd(plan.quote.payout)} to my bank ending in {plan.bank.mask}.
                    </label>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button onClick={send} disabled={!agree || !!busy} className={btn}>{busy === "send" ? "Sending…" : "Send TSD & cash out"}</button>
                      <button onClick={() => { setPlan(null); setAgree(false); wipe(); }} disabled={!!busy} className={ghost}>Back</button>
                    </div>
                  </>
                )}
              </Card>
            )}
          </>
        )}
        {err && <p className="text-sm text-destructive">{err}</p>}
      </div>
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="text-right text-foreground">{v}</dd>
    </div>
  );
}
