import { signOutEverywhere } from "@/components/site/HonestMoneySignIn";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/site/PageHeader";
import { openPlaidLink } from "@/lib/plaid/plaid-link";
import {
  addMyBank,
  createWalletLinkCode,
  getMyAccount,
  getWalletLinkCodeStatus,
  listMyOrders,
  removeBank,
  saveMyProfile,
  setDefaultBank,
  startMyBankLink,
  unlinkWallet,
} from "@/lib/account/account.functions";

type Tab = "overview" | "activity" | "banks" | "wallets" | "profile";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab | undefined } => ({
    tab: ["overview", "activity", "banks", "wallets", "profile"].includes(String(s["tab"])) ? (s["tab"] as Tab) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "My Account — VectorPay" },
      { name: "description", content: "Your VectorPay trades, payout banks and linked wallets." },
      { property: "og:title", content: "My Account — VectorPay" },
      { property: "og:description", content: "Your VectorPay trades, payout banks and linked wallets." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Dashboard,
});

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const when = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const btn = "bg-gradient-primary inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-semibold text-background disabled:opacity-60";
const ghost = "inline-flex h-9 items-center rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60";
const input = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40";

const STATUS_LABEL: Record<string, string> = {
  pending: "Started", verifying: "Under review", debit_submitted: "Bank debit sent", settled: "Funds settled",
  returned: "Bank returned", awaiting_deposit: "Waiting for coins", confirming: "Confirming on chain",
  review: "Final review", paying: "Payout on its way", paid: "Paid", completed: "Complete", failed: "Failed", cancelled: "Cancelled",
};
const TRANSFER_LABEL: Record<string, string> = {
  pending: "Waiting for coins", confirming: "Confirming on chain", credited: "Received", rejected: "Not accepted",
};

function Dashboard() {
  const { tab = "overview" } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fetchAccount = useServerFn(getMyAccount);
  const account = useQuery({ queryKey: ["my-account"], queryFn: () => fetchAccount() });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await signOutEverywhere("/account");
  }

  const a = account.data;
  const needsProfile = a && !a.profile;
  const needsBank = a && a.profile && a.banks.length === 0;

  return (
    <section className="bg-background pt-28 pb-16">
      <div className="container mx-auto max-w-5xl px-4">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">{a?.email}</p>
            <h1 className="text-3xl font-bold text-foreground">
              {a?.profile ? `Hi, ${a.profile.full_name.split(" ")[0]}` : "Your VectorPay account"}
            </h1>
          </div>
          <div className="flex gap-2">
            {a?.profile && a.banks.length > 0 && (
              // Full page load on purpose: the cash-out page runs with no third-party scripts.
              <a href="/cash-out" className={btn}>Cash out TSD</a>
            )}
            <button onClick={signOut} className={ghost}>Sign out</button>
          </div>
        </div>

        {account.isLoading ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : account.error ? (
          <p className="text-destructive">{(account.error as Error).message}</p>
        ) : needsProfile ? (
          <Onboard step={1}><ProfileForm onDone={() => account.refetch()} /></Onboard>
        ) : needsBank ? (
          <Onboard step={2}><AddBank onDone={() => account.refetch()} primary /></Onboard>
        ) : a ? (
          <>
            <nav className="mb-6 flex flex-wrap gap-1 border-b border-border">
              {(["overview", "activity", "banks", "wallets", "profile"] as Tab[]).map((t) => (
                <button
                  key={t}
                  onClick={() => navigate({ to: "/dashboard", search: { tab: t } })}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium capitalize ${tab === t ? "border-accent text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  {t}
                </button>
              ))}
            </nav>
            {tab === "overview" && <Overview account={a} />}
            {tab === "activity" && <Activity />}
            {tab === "banks" && <Banks account={a} />}
            {tab === "wallets" && <Wallets account={a} />}
            {tab === "profile" && <Card><ProfileForm initial={a.profile} onDone={() => account.refetch()} /></Card>}
          </>
        ) : null}
      </div>
    </section>
  );
}

type Account = Awaited<ReturnType<typeof getMyAccount>>;

function Onboard({ step, children }: { step: number; children: React.ReactNode }) {
  const steps = ["About you", "Payout bank", "Connect wallet"];
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <ol className="flex gap-2">
        {steps.map((s, i) => (
          <li key={s} className={`flex-1 rounded-md border px-3 py-2 text-xs font-medium ${i + 1 === step ? "border-accent text-foreground" : i + 1 < step ? "border-border text-muted-foreground" : "border-border text-muted-foreground"}`}>
            {i + 1 < step && <span aria-label="done" className="mr-1.5 font-bold text-accent">✓</span>}
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <Card>{children}</Card>
    </div>
  );
}

function ProfileForm({ initial, onDone }: { initial?: Account["profile"]; onDone: () => void }) {
  const save = useServerFn(saveMyProfile);
  const [f, setF] = useState({
    fullName: initial?.full_name ?? "",
    addressLine1: initial?.address_line1 ?? "",
    addressLine2: initial?.address_line2 ?? "",
    city: initial?.city ?? "",
    state: initial?.state ?? "",
    postalCode: initial?.postal_code ?? "",
  });
  const m = useMutation({ mutationFn: () => save({ data: f }), onSuccess: onDone });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3">
      <h2 className="text-lg font-bold text-foreground">{initial ? "Your details" : "Tell us about you"}</h2>
      {!initial && <p className="text-sm text-muted-foreground">We need your legal name and mailing address for bank payouts. Asked only once.</p>}
      <input className={input} placeholder="Full legal name" required value={f.fullName} onChange={set("fullName")} />
      <input className={input} placeholder="Street address" required value={f.addressLine1} onChange={set("addressLine1")} />
      <input className={input} placeholder="Apt, suite (optional)" value={f.addressLine2} onChange={set("addressLine2")} />
      <div className="grid grid-cols-3 gap-2">
        <input className={input} placeholder="City" required value={f.city} onChange={set("city")} />
        <input className={input} placeholder="State" required maxLength={2} value={f.state} onChange={set("state")} />
        <input className={input} placeholder="ZIP" required value={f.postalCode} onChange={set("postalCode")} />
      </div>
      {m.error ? <p className="text-sm text-destructive">{(m.error as Error).message}</p> : null}
      {m.isSuccess && initial ? <p className="text-sm text-muted-foreground">Saved.</p> : null}
      <button className={btn} disabled={m.isPending}>{m.isPending ? "Saving…" : initial ? "Save changes" : "Continue"}</button>
    </form>
  );
}

function AddBank({ onDone, primary }: { onDone: () => void; primary?: boolean }) {
  const start = useServerFn(startMyBankLink);
  const add = useServerFn(addMyBank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const redirectUri = window.location.origin.startsWith("https://") ? `${window.location.origin}/dashboard` : undefined;
      const { linkToken } = await start({ data: redirectUri ? { redirectUri } : {} });
      const out = await openPlaidLink(linkToken);
      await add({ data: out });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bank connection failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {primary && (
        <>
          <h2 className="text-lg font-bold text-foreground">Connect your payout bank</h2>
          <p className="text-sm text-muted-foreground">This is where your cash-outs are paid. Linked securely through Plaid; we store it encrypted and only ever show the last 4 digits.</p>
        </>
      )}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <button onClick={go} disabled={busy} className={primary ? btn : ghost}>{busy ? "Connecting…" : primary ? "Connect bank" : "+ Add another bank"}</button>
    </div>
  );
}

function Overview({ account }: { account: Account }) {
  const fetchOrders = useServerFn(listMyOrders);
  const orders = useQuery({ queryKey: ["my-orders"], queryFn: () => fetchOrders() });
  const def = account.banks.find((b) => b.is_default) ?? account.banks[0];
  const attention = (orders.data ?? []).filter((o) => ["returned", "failed", "verifying"].includes(o.status));
  return (
    <div className="space-y-6">
      {account.wallets.length === 0 && (
        <Card><LinkWallet /></Card>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Payout bank</p>
          <p className="mt-1 font-semibold text-foreground">{def ? `${def.institution ?? "Bank"} •••• ${def.mask}` : "None"}</p>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Linked wallets</p>
          <p className="mt-1 font-semibold text-foreground">{account.wallets.length ? account.wallets.map((w) => w.wallet).join(", ") : "None yet"}</p>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Orders</p>
          <p className="mt-1 font-semibold text-foreground">{orders.data?.length ?? "…"}</p>
        </Card>
      </div>
      {attention.length > 0 && (
        <Card className="border-destructive/40">
          <p className="font-semibold text-foreground">Needs attention</p>
          {attention.map((o) => <p key={o.id} className="text-sm text-muted-foreground">{o.reference}: {STATUS_LABEL[o.status] ?? o.status}</p>)}
        </Card>
      )}
      <Card>
        <p className="mb-3 font-semibold text-foreground">Recent activity</p>
        <OrderTable orders={(orders.data ?? []).slice(0, 5)} loading={orders.isLoading} />
      </Card>
    </div>
  );
}

type Order = Awaited<ReturnType<typeof listMyOrders>>[number];

function OrderTable({ orders, loading }: { orders: Order[]; loading?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!orders.length) return <p className="text-sm text-muted-foreground">No orders yet. Cash-outs and buys from your linked wallet show up here.</p>;
  return (
    <div className="divide-y divide-border">
      {orders.map((o) => (
        <div key={o.id} className="py-3">
          <button onClick={() => setOpen(open === o.id ? null : o.id)} className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {o.side === "sell" ? "Cash out" : "Buy"} {o.assetAmount} {o.asset}
                <span className="ml-2 text-xs font-normal text-muted-foreground">{o.chain?.toUpperCase()}</span>
              </p>
              <p className="text-xs text-muted-foreground">{when(o.at)} · {o.reference}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-semibold text-foreground">{usd(o.usdAmount)}</p>
              <p className="text-xs text-muted-foreground">{STATUS_LABEL[o.status] ?? o.status}</p>
            </div>
          </button>
          {open === o.id && (
            <div className="mt-3 grid gap-2 rounded-md bg-muted/40 p-3 text-xs text-muted-foreground sm:grid-cols-2">
              <p>Fee: <span className="text-foreground">{usd(o.feeUsd)}</span></p>
              <p>Bank: <span className="text-foreground">{o.bank ? `${o.bank.institution ?? "Bank"} •••• ${o.bank.mask}` : "—"}</span></p>
              <p>Wallet: <span className="text-foreground">{o.wallet}</span></p>
              <p className="break-all">Payout txid: <span className="text-foreground">{o.txid ?? "—"}</span></p>
              {o.transfers.length > 0 && (
                <div className="sm:col-span-2">
                  <p className="mb-1">Transfers ({o.transfers.length})</p>
                  <div className="overflow-x-auto rounded border border-border bg-background">
                    <table className="w-full text-left">
                      <thead className="text-muted-foreground">
                        <tr><th className="px-2 py-1">Coin</th><th className="px-2 py-1">Amount</th><th className="px-2 py-1">From</th><th className="px-2 py-1">Transaction</th><th className="px-2 py-1">Status</th></tr>
                      </thead>
                      <tbody className="divide-y divide-border text-foreground">
                        {o.transfers.map((t, i) => (
                          <tr key={i}>
                            <td className="px-2 py-1">{t.asset} <span className="text-muted-foreground">{t.chain.toUpperCase()}</span></td>
                            <td className="px-2 py-1">{t.amount ?? "—"}{t.credited > 0 ? ` (credited ${t.credited})` : ""}</td>
                            <td className="px-2 py-1 font-mono">{t.from ? `${t.from.slice(0, 6)}…${t.from.slice(-4)}` : "—"}</td>
                            <td className="px-2 py-1 font-mono" title={t.txid ?? ""}>{t.txid ? `${t.txid.slice(0, 8)}…${t.txid.slice(-6)}` : "Not sent yet"}</td>
                            <td className="px-2 py-1">{TRANSFER_LABEL[t.status] ?? t.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="mb-1">Progress</p>
                <ol className="space-y-0.5">
                  {o.history.map((h, i) => <li key={i}>• {STATUS_LABEL[h.status] ?? h.status} — {when(h.at)}</li>)}
                </ol>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Activity() {
  const fetchOrders = useServerFn(listMyOrders);
  const orders = useQuery({ queryKey: ["my-orders"], queryFn: () => fetchOrders() });
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [q, setQ] = useState("");
  const list = (orders.data ?? []).filter(
    (o) => (side === "all" || o.side === side) && (!q || `${o.reference} ${o.asset} ${o.status}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <Card>
      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "sell", "buy"] as const).map((s) => (
          <button key={s} onClick={() => setSide(s)} className={`${ghost} ${side === s ? "bg-muted" : ""}`}>
            {s === "all" ? "All" : s === "sell" ? "Cash-outs" : "Buys"}
          </button>
        ))}
        <input className={`${input} max-w-xs`} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <OrderTable orders={list} loading={orders.isLoading} />
    </Card>
  );
}

function Banks({ account }: { account: Account }) {
  const qc = useQueryClient();
  const makeDefault = useServerFn(setDefaultBank);
  const remove = useServerFn(removeBank);
  const refresh = () => qc.invalidateQueries({ queryKey: ["my-account"] });
  const def = useMutation({ mutationFn: (id: string) => makeDefault({ data: { id } }), onSuccess: refresh });
  const del = useMutation({ mutationFn: (id: string) => remove({ data: { id } }), onSuccess: refresh });
  return (
    <Card className="space-y-4">
      <p className="font-semibold text-foreground">Payout banks</p>
      <div className="divide-y divide-border">
        {account.banks.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {b.institution ?? "Bank"} {b.subtype} •••• {b.mask}
                {b.is_default && <span className="ml-2 rounded bg-accent/15 px-2 py-0.5 text-xs text-accent">Default</span>}
              </p>
              <p className="text-xs text-muted-foreground">Added {when(b.created_at)}{b.last_used_at ? ` · last used ${when(b.last_used_at)}` : ""}</p>
            </div>
            <div className="flex gap-2">
              {!b.is_default && <button className={ghost} onClick={() => def.mutate(b.id)}>Make default</button>}
              <button className={ghost} onClick={() => confirm("Remove this bank?") && del.mutate(b.id)}>Remove</button>
            </div>
          </div>
        ))}
        {!account.banks.length && <p className="py-3 text-sm text-muted-foreground">No banks linked.</p>}
      </div>
      <AddBank onDone={refresh} />
    </Card>
  );
}

function Wallets({ account }: { account: Account }) {
  const qc = useQueryClient();
  const unlink = useServerFn(unlinkWallet);
  const m = useMutation({ mutationFn: (id: string) => unlink({ data: { id } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["my-account"] }) });
  return (
    <div className="space-y-6">
      <Card>
        <p className="mb-3 font-semibold text-foreground">Linked wallets</p>
        {account.wallets.length ? (
          <div className="divide-y divide-border">
            {account.wallets.map((w) => (
              <div key={w.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{w.wallet}</p>
                  <p className="text-xs text-muted-foreground">Customer ID {w.refHint} · linked {when(w.linkedAt)}</p>
                </div>
                <button className={ghost} onClick={() => confirm("Unlink this wallet?") && m.mutate(w.id)}>Unlink</button>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">No wallets linked yet.</p>}
      </Card>
      <Card><LinkWallet /></Card>
    </div>
  );
}

function LinkWallet() {
  const qc = useQueryClient();
  const create = useServerFn(createWalletLinkCode);
  const status = useServerFn(getWalletLinkCodeStatus);
  const [code, setCode] = useState<{ id: string; code: string; expiresAt: string } | null>(null);
  const [state, setState] = useState<"idle" | "waiting" | "linked" | "expired">("idle");
  const gen = useMutation({
    mutationFn: () => create(),
    onSuccess: (c) => { setCode(c); setState("waiting"); },
  });

  useEffect(() => {
    if (!code || state !== "waiting") return;
    const t = setInterval(async () => {
      const s = await status({ data: { id: code.id } });
      if (s.state === "linked") { setState("linked"); qc.invalidateQueries({ queryKey: ["my-account"] }); }
      else if (s.state !== "waiting") setState("expired");
    }, 3000);
    return () => clearInterval(t);
  }, [code, state, status, qc]);

  const pretty = code ? `${code.code.slice(0, 4)}-${code.code.slice(4)}` : "";
  const deepLink = code ? `beekeeper://link-vectorpay?code=${code.code}` : "";

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-foreground">Connect your wallet</h2>
        <p className="text-sm text-muted-foreground">
          In Beekeeper, open Cash out → <span className="text-foreground">Link VectorPay</span> and scan this code, or type it in. The code works once and expires in 10 minutes.
        </p>
      </div>
      {state === "linked" ? (
        <p className="rounded-md border border-accent/40 bg-accent/10 p-3 text-sm font-medium text-foreground">Wallet linked. Cash-outs from it now go straight to your default bank.</p>
      ) : state === "waiting" && code ? (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div className="rounded-lg border border-border bg-background p-3">
            <QRCodeSVG value={deepLink} size={176} />
          </div>
          <div className="space-y-3 text-center sm:text-left">
            <p className="font-mono text-3xl font-bold tracking-widest text-foreground">{pretty}</p>
            <a href={deepLink} className={btn}>Open in Beekeeper</a>
            <p className="text-xs text-muted-foreground">Waiting for your wallet… this page updates by itself.</p>
          </div>
        </div>
      ) : (
        <>
          {state === "expired" && <p className="text-sm text-destructive">That code expired. Get a new one.</p>}
          <button onClick={() => gen.mutate()} disabled={gen.isPending} className={btn}>
            {gen.isPending ? "Creating code…" : "Show link code"}
          </button>
          {gen.error ? <p className="text-sm text-destructive">{(gen.error as Error).message}</p> : null}
        </>
      )}
    </div>
  );
}
