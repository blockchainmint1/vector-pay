import { signOutEverywhere } from "@/components/site/HonestMoneySignIn";
import { approveSweepReview, attachSweepBank, getDepositAddresses, getTreasuryReport, listCashoutTransfers, recheckCashoutDeposits } from "@/lib/cashout/cashout.functions";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { AdminIntegrations } from "@/components/site/AdminIntegrations";
import { AchOperations } from "@/components/site/AchOperations";
import { AdminCustomers } from "@/components/site/AdminCustomers";
import { VaultXpubLink } from "@/components/site/VaultXpubLink";
import { revealAchDetails } from "@/lib/ach/ach.functions";
import {
  createCryptoTransaction,
  deleteCryptoTransaction,
  fulfillCryptoTransaction,
  getAdminAccess,
  listCryptoTransactions,
  updateCryptoTransactionStatus,
} from "@/lib/admin.functions";



export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Operations Console — VectorPay LLC" },
      { name: "description", content: "Internal VectorPay ledger for account topups and cashouts." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

type Direction = "topup" | "cashout";
type Status =
  | "pending"
  | "verifying"
  | "debit_submitted"
  | "settled"
  | "returned"
  | "awaiting_deposit"
  | "confirming"
  | "review"
  | "paying"
  | "paid"
  | "completed"
  | "failed"
  | "cancelled";

const statuses: Status[] = ["pending", "verifying", "debit_submitted", "settled", "returned", "awaiting_deposit", "confirming", "review", "paying", "paid", "completed", "failed", "cancelled"];

const emptyForm = {
  direction: "topup" as Direction,
  status: "completed" as Status,
  merchantName: "",
  merchantEmail: "",
  asset: "USDT",
  assetAmount: "",
  usdAmount: "",
  rate: "",
  feeUsd: "",
  externalReference: "",
  notes: "",
};

const usd = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);

function AdminPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const access = useServerFn(getAdminAccess);
  const list = useServerFn(listCryptoTransactions);
  const create = useServerFn(createCryptoTransaction);
  const updateStatus = useServerFn(updateCryptoTransactionStatus);
  const remove = useServerFn(deleteCryptoTransaction);
  const fulfill = useServerFn(fulfillCryptoTransaction);


  const [form, setForm] = useState(emptyForm);
  // The open tab lives in the address (#treasury …) so a reload or a shared link lands on it.
  const [tab, setTab] = useState<AdminTab>("ledger");
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (ADMIN_TABS.some((t) => t.id === h)) setTab(h as AdminTab);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const [filter, setFilter] = useState<"all" | Direction>("all");
  const [error, setError] = useState<string | null>(null);

  const accessQuery = useQuery({ queryKey: ["admin-access"], queryFn: () => access() });

  const txQuery = useQuery({
    queryKey: ["crypto-transactions", filter],
    enabled: accessQuery.data?.isAdmin === true,
    queryFn: () =>
      list({ data: filter === "all" ? { limit: 100 } : { direction: filter, limit: 100 } }),
  });

  const createMutation = useMutation({
    mutationFn: (values: typeof emptyForm) =>
      create({
        data: {
          direction: values.direction,
          status: values.status,
          merchantName: values.merchantName,
          merchantEmail: values.merchantEmail,
          asset: values.asset,
          assetAmount: Number(values.assetAmount || 0),
          usdAmount: Number(values.usdAmount || 0),
          rate: values.rate ? Number(values.rate) : undefined,
          feeUsd: Number(values.feeUsd || 0),
          externalReference: values.externalReference,
          notes: values.notes,
        },
      }),
    onSuccess: () => {
      setForm(emptyForm);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["crypto-transactions"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const statusMutation = useMutation({
    mutationFn: (vars: { id: string; status: Status }) => updateStatus({ data: vars }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["crypto-transactions"] }),
  });

  const fulfillMutation = useMutation({
    mutationFn: (vars: { id: string; txid: string; status?: Status | undefined }) =>
      fulfill({ data: vars.status ? { id: vars.id, txid: vars.txid, status: vars.status } : { id: vars.id, txid: vars.txid } }),

    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["crypto-transactions"] });
    },
    onError: (err: Error) => setError(err.message),
  });


  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["crypto-transactions"] }),
  });

  if (accessQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Checking access…
      </div>
    );
  }

  if (!accessQuery.data?.isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md rounded-lg border border-border bg-card p-8 text-center shadow-soft">
          <h1 className="text-xl font-semibold text-foreground">Access denied</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your account is signed in but has not been granted the administrator role.
          </p>
          <button
            onClick={async () => {
              await signOutEverywhere("/auth");
            }}
            className="mt-6 inline-flex h-10 items-center justify-center rounded-md border border-input px-4 text-sm font-medium text-foreground hover:bg-accent/10"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const rows = txQuery.data ?? [];
  const totals = rows.reduce(
    (acc, row) => {
      const amount = Number(row.usd_amount);
      if (row.status !== "completed") return acc;
      if (row.direction === "topup") acc.topups += amount;
      else acc.cashouts += amount;
      acc.fees += Number(row.fee_usd);
      return acc;
    },
    { topups: 0, cashouts: 0, fees: 0 },
  );

  return (
    <section className="min-h-screen bg-background pt-28 pb-16">
      <div className="container mx-auto px-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Operations Console</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Internal ledger for account topups and cashouts. Entries can be recorded manually or
              received automatically through the partner order API.
            </p>
          </div>
          <button
            onClick={async () => {
              await signOutEverywhere("/auth");
            }}
            className="inline-flex h-10 items-center justify-center rounded-md border border-input px-4 text-sm font-medium text-foreground hover:bg-accent/10"
          >
            Sign out
          </button>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <SummaryCard label="Topups (completed)" value={usd(totals.topups)} />
          <SummaryCard label="Cashouts (completed)" value={usd(totals.cashouts)} />
          <SummaryCard label="Fees recorded" value={usd(totals.fees)} />
        </div>

        <Tabs
          value={tab}
          onValueChange={(v) => {
            setTab(v as AdminTab);
            window.history.replaceState(null, "", `#${v}`);
          }}
          className="mt-8"
        >
          <div className="sticky top-16 z-10 -mx-4 overflow-x-auto border-b border-border bg-background/95 px-4 py-2 backdrop-blur">
            <TabsList className="h-10">
              {ADMIN_TABS.map((t) => (
                <TabsTrigger key={t.id} value={t.id} className="px-4">
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="record" className="mt-6">
          <form
            className="max-w-xl rounded-lg border border-border bg-card p-6 shadow-soft"
            onSubmit={(event) => {
              event.preventDefault();
              createMutation.mutate(form);
            }}
          >
            <h2 className="text-lg font-semibold text-foreground">Record entry</h2>
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type">
                  <select
                    value={form.direction}
                    onChange={(e) => setForm({ ...form, direction: e.target.value as Direction })}
                    className={inputClass}
                  >
                    <option value="topup">Topup</option>
                    <option value="cashout">Cashout</option>
                  </select>
                </Field>
                <Field label="Status">
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as Status })}
                    className={inputClass}
                  >
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Merchant name">
                <input
                  required
                  value={form.merchantName}
                  onChange={(e) => setForm({ ...form, merchantName: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Merchant email (optional)">
                <input
                  type="email"
                  value={form.merchantEmail}
                  onChange={(e) => setForm({ ...form, merchantEmail: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Asset">
                  <input
                    value={form.asset}
                    onChange={(e) => setForm({ ...form, asset: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Asset amount">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={form.assetAmount}
                    onChange={(e) => setForm({ ...form, assetAmount: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Rate">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={form.rate}
                    onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="USD amount">
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.usdAmount}
                    onChange={(e) => setForm({ ...form, usdAmount: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="Fee (USD)">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.feeUsd}
                    onChange={(e) => setForm({ ...form, feeUsd: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>
              <Field label="Reference / order ID">
                <input
                  value={form.externalReference}
                  onChange={(e) => setForm({ ...form, externalReference: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Notes">
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className={inputClass}
                />
              </Field>
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="bg-gradient-primary inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {createMutation.isPending ? "Saving…" : "Save entry"}
              </button>
            </div>
          </form>
          </TabsContent>

          <TabsContent value="ledger" className="mt-6">
          <div className="rounded-lg border border-border bg-card shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-6">
              <h2 className="text-lg font-semibold text-foreground">Ledger</h2>
              <div className="flex gap-2">
                {(["all", "topup", "cashout"] as const).map((option) => (
                  <button
                    key={option}
                    onClick={() => setFilter(option)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                      filter === option
                        ? "bg-primary text-background"
                        : "border border-input text-muted-foreground hover:bg-accent/10"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Merchant</th>
                    <th className="px-4 py-3">Asset</th>
                    <th className="px-4 py-3">USD</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {txQuery.isLoading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        Loading…
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        No entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.id} className="border-t border-border align-top">
                        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                          {new Date(row.occurred_at).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 font-medium capitalize text-foreground">
                          {row.direction}
                        </td>
                        <td className="px-4 py-3">
                          <span className="block text-foreground">{row.merchant_name}</span>
                          {row.merchant_email ? (
                            <span className="block text-xs text-muted-foreground">
                              {row.merchant_email}
                            </span>
                          ) : null}
                          {row.external_reference ? (
                            <span className="block text-xs text-muted-foreground">
                              {row.external_reference}
                            </span>
                          ) : null}
                          {row.direction === "cashout" &&
                          !(row as Record<string, unknown>)['bank_verified_at'] &&
                          ["confirming", "awaiting_deposit", "pending"].includes(row.status) ? (
                            <NeedsBank reference={row.external_reference ?? row.id} status={row.status} />
                          ) : null}
                          <OrderDetails
                            row={row}
                            busy={fulfillMutation.isPending}
                            onFulfill={(txid, status) =>
                              fulfillMutation.mutate({ id: row.id, txid, status })
                            }
                          />

                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                          {Number(row.asset_amount)} {row.asset}
                          {row.chain ? (
                            <span className="block text-xs uppercase">{row.chain}</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-foreground">
                          {usd(Number(row.usd_amount))}
                          {Number(row.fee_usd) > 0 ? (
                            <span className="block text-xs text-muted-foreground">
                              fee {usd(Number(row.fee_usd))}
                            </span>
                          ) : null}
                        </td>

                        <td className="px-4 py-3 text-xs capitalize text-muted-foreground">
                          {row.source}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={row.status}
                            onChange={(e) =>
                              statusMutation.mutate({
                                id: row.id,
                                status: e.target.value as Status,
                              })
                            }
                            className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
                          >
                            {statuses.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => deleteMutation.mutate(row.id)}
                            className="text-xs font-medium text-destructive hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          </TabsContent>

          <TabsContent value="customers">
            <AdminCustomers />
          </TabsContent>
          <TabsContent value="treasury">
            <TreasuryPanel />
            <DepositAddressesPanel />
          </TabsContent>
          <TabsContent value="bank">
            <AchOperations />
          </TabsContent>
          <TabsContent value="partners">
            <AdminIntegrations />
          </TabsContent>
        </Tabs>
      </div>
    </section>

  );
}

const ADMIN_TABS = [
  { id: "ledger", label: "Ledger" },
  { id: "record", label: "Record entry" },
  { id: "customers", label: "Customers" },
  { id: "treasury", label: "Treasury & addresses" },
  { id: "bank", label: "Bank files" },
  { id: "partners", label: "Fees & partners" },
] as const;
type AdminTab = (typeof ADMIN_TABS)[number]["id"];

const inputClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40";

const HIDDEN_PAYLOAD_KEYS = new Set([
  "reference",
  "order_id",
  "external_reference",
  "customer_name",
  "name",
  "customer_email",
  "email",
  "usd_amount",
  "amount_usd",
  "amount",
  "asset",
  "chain",
  "network",
  "side",
  "type",
  "direction",
  "metadata",
]);

type GateCheck = { id?: string; label?: string; status?: string; detail?: string };

const CHAIN_NAMES: Record<string, string> = { eth: "Ethereum", base: "Base", bsc: "BNB Chain", tron: "TRON", txc: "TEXITcoin" };
const fmt = (n: number | null | undefined, d = 2) => (n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));

/** Treasury wallets: live on-chain balance vs. what the ledger credited. */
function TreasuryPanel() {
  const get = useServerFn(getTreasuryReport);
  const q = useQuery({ queryKey: ["treasury"], queryFn: () => get(), staleTime: 60_000 });
  const d = q.data;
  const tokens = d?.recon.filter((r) => !r.gas) ?? [];
  const gas = d?.recon.filter((r) => r.gas) ?? [];
  const totalOnchain = tokens.reduce((s, r) => s + (r.onchain ?? 0), 0);
  const totalCredited = tokens.reduce((s, r) => s + r.credited, 0);
  const problems = tokens.filter((r) => r.state === "short" || r.state === "unknown").length;
  const badge = (s: string) =>
    s === "ok" ? "bg-accent/15 text-accent" : s === "extra" ? "bg-muted text-foreground" : "bg-destructive/15 text-destructive";
  const label = (s: string) => (s === "ok" ? "Matches" : s === "extra" ? "Extra on chain" : s === "short" ? "SHORT" : "Couldn't read");
  return (
    <section className="mt-8 rounded-lg border border-border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-medium text-foreground">Treasury wallets &amp; reconciliation</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Live blockchain balance of each receiving wallet compared with the coins we've credited to cash-outs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void q.refetch()}
          disabled={q.isFetching}
          className="rounded-md border border-input px-3 py-1 text-xs text-foreground hover:border-accent disabled:opacity-50"
        >
          {q.isFetching ? "Checking chains…" : "Refresh balances"}
        </button>
      </div>
      {q.error ? <p className="mt-3 text-xs text-destructive">{(q.error as Error).message}</p> : null}
      {d ? (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <Stat k="Stablecoins on chain" v={`$${fmt(totalOnchain)}`} />
            <Stat k="Credited to cash-outs" v={`$${fmt(totalCredited)}`} />
            <Stat k={`Payouts still owed (${d.ordersOwed})`} v={`$${fmt(d.payoutsOwedUsd)}`} />
            <Stat k="Status" v={problems ? `${problems} need attention` : "All good to go"} bad={problems > 0} />
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1 pr-3">Network</th>
                  <th className="py-1 pr-3">Coin</th>
                  <th className="py-1 pr-3 text-right">On chain</th>
                  <th className="py-1 pr-3 text-right">Credited</th>
                  <th className="py-1 pr-3 text-right">Arriving</th>
                  <th className="py-1 pr-3 text-right">Difference</th>
                  <th className="py-1">Check</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((r) => (
                  <tr key={`${r.chain}-${r.asset}`} className="border-t border-border text-foreground">
                    <td className="py-1 pr-3">{CHAIN_NAMES[r.chain] ?? r.chain}</td>
                    <td className="py-1 pr-3">{r.asset}</td>
                    <td className="py-1 pr-3 text-right">{fmt(r.onchain)}</td>
                    <td className="py-1 pr-3 text-right">{fmt(r.credited)}</td>
                    <td className="py-1 pr-3 text-right">{fmt(r.pending)}</td>
                    <td className="py-1 pr-3 text-right">{fmt(r.difference)}</td>
                    <td className="py-1">
                      <span className={`rounded px-1.5 py-0.5 ${badge(r.state)}`} title={r.error}>{label(r.state)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Gas for moving funds:{" "}
            {gas.map((g) => `${CHAIN_NAMES[g.chain]} ${fmt(g.onchain, 4)} ${g.asset}`).join(" · ") || "—"}
          </p>
          <dl className="mt-2 space-y-1 text-xs">
            {Object.entries(d.addresses).map(([k, v]) => (
              <Row key={k} k={CHAIN_NAMES[k] ?? k} v={v} />
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            "SHORT" means the wallet holds less than we credited — coins left the wallet or a credit is wrong. "Extra on chain"
            is money that arrived without a matching cash-out (or wasn't moved out yet). Checked {new Date(d.checkedAt).toLocaleString()}.
          </p>
        </>
      ) : q.isLoading ? (
        <p className="mt-3 text-xs text-muted-foreground">Checking chains…</p>
      ) : null}
    </section>
  );
}

function Stat({ k, v, bad }: { k: string; v: string; bad?: boolean }) {
  return (
    <div className="rounded-md bg-muted p-2">
      <div className="text-xs text-muted-foreground">{k}</div>
      <div className={`font-medium ${bad ? "text-destructive" : "text-foreground"}`}>{v}</div>
    </div>
  );
}

/** Shared receiving addresses (from the SEED secret) to paste into Beekeeper. */
function DepositAddressesPanel() {
  const get = useServerFn(getDepositAddresses);
  const q = useQuery({ queryKey: ["deposit-addresses"], queryFn: () => get() });
  const addrs = q.data?.addresses ?? {};
  const json = JSON.stringify(addrs);
  return (
    <section className="mt-8 rounded-lg border border-border p-4 text-sm">
      <h2 className="font-medium text-foreground">Cash-out deposit addresses</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        One shared address per chain. Paste the line below into Beekeeper as CASHOUT_DEPOSIT_ADDRESSES.
      </p>
      <dl className="mt-2 space-y-1 text-xs">
        {Object.entries(addrs).map(([k, v]) => (
          <Row key={k} k={k} v={`${v}  · from ${({ vault: "HME Vault", seed: "SEED secret", override: "manual override" } as Record<string, string>)[q.data?.sources[k] ?? ""] ?? "?"}`} />
        ))}
      </dl>
      {Object.keys(addrs).length ? (
        <div className="mt-2 flex gap-2">
          <code className="flex-1 break-all rounded-md bg-muted p-2 text-xs text-foreground">{json}</code>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(json)}
            className="rounded-md border border-input px-2 text-xs text-foreground hover:border-accent"
          >
            Copy
          </button>
        </div>
      ) : (
        <p className="mt-2 text-xs text-destructive">{q.isLoading ? "Loading…" : "No addresses yet — link HME Vault below."}</p>
      )}
      {q.data && <VaultXpubLink seedConfigured={q.data.seedConfigured} linked={q.data.vault.length > 0} />}
    </section>
  );
}

/** Signed crypto deposits attached to a cash-out, with per-check results. */
/** Cash-out with no payout bank yet: flag it and hand ops a link to send the customer. */
function NeedsBank({ reference, status }: { reference: string; status: string }) {
  const [copied, setCopied] = useState(false);
  const url = `${typeof window === "undefined" ? "" : window.location.origin}/checkout?reference=${encodeURIComponent(reference)}`;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <span className={status === "confirming" ? "rounded bg-destructive/15 px-1.5 py-0.5 font-medium text-destructive" : "rounded bg-muted px-1.5 py-0.5 text-muted-foreground"}>
        {status === "confirming" ? "Needs bank — money received" : "No payout bank yet"}
      </span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(url);
          setCopied(true);
        }}
        className="rounded-md border border-input px-2 py-0.5 text-foreground hover:border-accent"
      >
        {copied ? "Link copied" : "Copy bank-link for customer"}
      </button>
    </span>
  );
}

function CashoutDeposits({ id }: { id: string }) {
  const list = useServerFn(listCashoutTransfers);
  const recheck = useServerFn(recheckCashoutDeposits);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["cashout-transfers", id], queryFn: () => list({ data: { id } }) });
  const m = useMutation({
    mutationFn: () => recheck({ data: { id } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cashout-transfers", id] });
      void qc.invalidateQueries();
    },
  });
  const rows = q.data?.rows ?? [];
  const credited = rows.reduce((s, r) => s + Number(r['credited_amount'] ?? 0), 0);
  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-foreground">Deposits ({rows.length})</p>
        <button
          type="button"
          onClick={() => m.mutate()}
          disabled={m.isPending}
          className="rounded-md border border-input px-2 py-1 text-xs text-foreground hover:border-accent disabled:opacity-50"
        >
          {m.isPending ? "Checking…" : "Re-check chain"}
        </button>
      </div>
      {m.data ? (
        <p className="mt-1 text-muted-foreground">
          Credited ${m.data.credited.toFixed(2)} · fee ${m.data.fee.toFixed(2)} · payout due{" "}
          <span className="text-foreground">${m.data.payout.toFixed(2)}</span>
        </p>
      ) : (
        <p className="mt-1 text-muted-foreground">Credited on chain: {credited.toFixed(2)}</p>
      )}
      {m.error ? <p className="mt-1 text-destructive">{(m.error as Error).message}</p> : null}
      {rows.length === 0 && !q.isLoading ? (
        <p className="mt-1 text-muted-foreground">No signed transfers on this order.</p>
      ) : null}
      <ul className="mt-2 space-y-2">
        {rows.map((r) => {
          const cs = Array.isArray(r['checks']) ? (r['checks'] as GateCheck[]) : [];
          return (
            <li key={String(r['id'])} className="rounded-md border border-border p-2">
              <p className="text-foreground">
                {String(r['asset'])} on {String(r['chain'])} ·{" "}
                <span className={r['status'] === "credited" ? "text-accent" : r['status'] === "rejected" ? "text-destructive" : "text-gold"}>
                  {String(r['status'])}
                </span>{" "}
                · credited {Number(r['credited_amount'] ?? 0)} (wallet said ${String(r['claimed_usd'] ?? "—")})
              </p>
              <p className="break-all text-muted-foreground">from {String(r['from_address'] ?? "—")}</p>
              <p className="break-all text-muted-foreground">txid {String(r['txid'] ?? "— (TSD claim)")}</p>
              <ul className="mt-1 space-y-0.5">
                {cs.filter((c) => c.id !== "txids_in_proof").map((c, i) => (
                  <li key={c.id ?? i} className="flex gap-2">
                    <span className={c.status === "pass" ? "text-accent" : c.status === "warn" ? "text-gold" : "text-destructive"}>
                      {c.status === "pass" ? "✓" : c.status === "warn" ? "!" : "✕"}
                    </span>
                    <span className="text-foreground">
                      {c.label}
                      {c.detail ? <span className="block break-all text-muted-foreground">{c.detail}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** TSD sweep ops actions: approve a payout that held for review, or retry the
 *  account-bank attach after it failed post-broadcast. */
function SweepOrderActions({ row }: { row: Record<string, unknown> }) {
  const approve = useServerFn(approveSweepReview);
  const attach = useServerFn(attachSweepBank);
  const qc = useQueryClient();
  const payload = (row['payload'] ?? {}) as Record<string, unknown>;
  const isSweep = row['source'] === "vectorpay_sweep";
  const inReview = isSweep && row['status'] === "review";
  const history = Array.isArray(row['status_history']) ? (row['status_history'] as { note?: string }[]) : [];
  const attachNeeded = isSweep && !row['bank_summary'] && history.some((h) => String(h.note ?? "").startsWith("BANK ATTACH NEEDED"));
  const bankFailed = isSweep && (Boolean(payload['bank_attach_failed']) || attachNeeded);
  const m = useMutation({
    mutationFn: async (kind: "approve" | "attach") =>
      kind === "approve" ? approve({ data: { id: String(row['id']) } }) : attach({ data: { id: String(row['id']) } }),
    onSuccess: () => void qc.invalidateQueries(),
  });
  if (!inReview && !bankFailed) return null;
  return (
    <section className="rounded-md border border-gold/50 bg-gold/10 p-3">
      {inReview ? (
        <p className="text-foreground">
          This sweep is over the review threshold. Verified payout due:{" "}
          <strong>${Number(payload['verified_payout_usd'] ?? 0).toFixed(2)}</strong>. Check the deposits above, then approve.
        </p>
      ) : null}
      {bankFailed ? (
        <p className="text-foreground">The transfer broadcast succeeded but the customer's bank didn't attach. Retry it here.</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {inReview ? (
          <button
            type="button"
            onClick={() => m.mutate("approve")}
            disabled={m.isPending}
            className="rounded-md border border-input px-3 py-1 text-sm text-foreground hover:border-accent disabled:opacity-50"
          >
            {m.isPending ? "Working…" : "Approve payout"}
          </button>
        ) : null}
        {bankFailed ? (
          <button
            type="button"
            onClick={() => m.mutate("attach")}
            disabled={m.isPending}
            className="rounded-md border border-input px-3 py-1 text-sm text-foreground hover:border-accent disabled:opacity-50"
          >
            {m.isPending ? "Working…" : "Attach account bank"}
          </button>
        ) : null}
      </div>
      {m.error ? <p className="mt-1 text-destructive">{(m.error as Error).message}</p> : null}
    </section>
  );
}

/** Bank/ACH verification data, wallet payload, and the on-chain fulfillment step. */
function OrderDetails({
  row,
  busy,
  onFulfill,
}: {
  row: Record<string, unknown>;
  busy: boolean;
  onFulfill: (txid: string, status?: Status | undefined) => void;
}) {
  const [txid, setTxid] = useState("");
  const payload = (row['payload'] ?? null) as Record<string, unknown> | null;
  const bank = (row['bank_summary'] ?? null) as {
    institution?: string;
    mask?: string;
    subtype?: string;
    routingLast4?: string;
    holderNames?: string[];
  } | null;
  const checks = Array.isArray(row['gate_checks']) ? (row['gate_checks'] as GateCheck[]) : [];
  const history = Array.isArray(row['status_history'])
    ? (row['status_history'] as { status?: string; at?: string; note?: string }[])
    : [];
  const direction = String(row['direction'] ?? "topup");
  const existingTxid = row['onchain_txid'] ? String(row['onchain_txid']) : "";

  const entries: [string, string][] = [];
  if (row['destination_address']) entries.push(["destination", String(row['destination_address'])]);
  if (row['deposit_address']) entries.push(["deposit address", String(row['deposit_address'])]);
  if (row['risk_decision']) entries.push(["plaid signal risk", String(row['risk_decision'])]);
  if (row['bank_verified_at'])
    entries.push(["bank verified", new Date(String(row['bank_verified_at'])).toLocaleString()]);
  if (row['authorized_at'])
    entries.push(["ach authorized", new Date(String(row['authorized_at'])).toLocaleString()]);
  if (payload) {
    for (const [k, v] of Object.entries(payload)) {
      if (HIDDEN_PAYLOAD_KEYS.has(k) || v === null || v === undefined || v === "") continue;
      entries.push([k, typeof v === "object" ? JSON.stringify(v) : String(v)]);
    }
  }

  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
        Bank / ACH &amp; fulfillment
      </summary>

      <div className="mt-2 space-y-3">
        <section>
          <p className="font-medium text-foreground">Bank account (via Plaid)</p>
          {bank ? (
            <dl className="mt-1 space-y-1">
              <Row k="institution" v={bank.institution ?? "—"} />
              <Row k="account" v={`${bank.subtype ?? "account"} ••${bank.mask ?? "????"}`} />
              <Row k="routing" v={bank.routingLast4 ? `••${bank.routingLast4}` : "—"} />
              <Row k="holder" v={(bank.holderNames ?? []).join(", ") || "—"} />
            </dl>
          ) : (
            <p className="mt-1 text-muted-foreground">
              Customer has not completed bank verification yet.
            </p>
          )}
          <RevealAch id={String(row['id'])} hasBank={Boolean(row['bank_summary'])} />
        </section>

        {direction === "cashout" ? <CashoutDeposits id={String(row['id'])} /> : null}
        {direction === "cashout" ? <SweepOrderActions row={row} /> : null}

        {checks.length > 0 ? (
          <section>
            <p className="font-medium text-foreground">Verification gate</p>
            <ul className="mt-1 space-y-1">
              {checks.map((c, i) => (
                <li key={c.id ?? i} className="flex gap-2">
                  <span
                    className={
                      c.status === "pass"
                        ? "text-accent"
                        : c.status === "warn"
                          ? "text-gold"
                          : "text-destructive"
                    }
                  >
                    {c.status === "pass" ? "✓" : c.status === "warn" ? "!" : "✕"}
                  </span>
                  <span className="text-foreground">
                    {c.label}
                    {c.detail ? (
                      <span className="block text-muted-foreground">{c.detail}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {entries.length > 0 ? (
          <section>
            <p className="font-medium text-foreground">Order data</p>
            <dl className="mt-1 space-y-1">
              {entries.map(([k, v]) => (
                <Row key={k} k={k.replace(/_/g, " ")} v={v} />
              ))}
            </dl>
          </section>
        ) : null}

        <section>
          <p className="font-medium text-foreground">
            {direction === "topup" ? "Send crypto to customer" : "Payout"}
          </p>
          {existingTxid ? (
            <p className="mt-1 break-all text-muted-foreground">
              Recorded txid: <span className="text-foreground">{existingTxid}</span>
            </p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <input
              value={txid}
              onChange={(e) => setTxid(e.target.value)}
              placeholder={direction === "topup" ? "On-chain txid of the send" : "Payout reference"}
              className="min-w-[220px] flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-xs text-foreground outline-none focus:border-accent"
            />
            <button
              type="button"
              disabled={busy || txid.trim().length < 4}
              onClick={() => onFulfill(txid.trim(), direction === "topup" ? "completed" : "paid")}
              className="bg-gradient-primary inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold text-background disabled:opacity-50"
            >
              {busy ? "Saving…" : direction === "topup" ? "Mark sent & complete" : "Mark paid"}
            </button>
            <button
              type="button"
              disabled={busy || txid.trim().length < 4}
              onClick={() => onFulfill(txid.trim())}
              className="inline-flex h-8 items-center rounded-md border border-input px-3 text-xs font-medium text-foreground disabled:opacity-50"
            >
              Record txid only
            </button>
          </div>
          <p className="mt-1 text-muted-foreground">
            Recording the send notifies the originating wallet via its status callback.
          </p>
        </section>

        {history.length > 0 ? (
          <section>
            <p className="font-medium text-foreground">Timeline</p>
            <ul className="mt-1 space-y-0.5 text-muted-foreground">
              {history.map((h, i) => (
                <li key={i}>
                  {h.at ? new Date(h.at).toLocaleString() : "—"} — {h.status}
                  {h.note ? ` · ${h.note}` : ""}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </details>
  );
}

/** Admin-only, audited reveal of the full account + routing numbers. */
function RevealAch({ id, hasBank }: { id: string; hasBank: boolean }) {
  const reveal = useServerFn(revealAchDetails);
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);

  const mutation = useMutation({
    mutationFn: () => reveal({ data: { id, reason: reason.trim() } }),
  });

  if (!hasBank) {
    return (
      <p className="mt-1 text-muted-foreground">
        Full account and routing numbers appear here once the customer verifies a bank account.
      </p>
    );
  }

  const d = mutation.data;

  return (
    <div className="mt-2 rounded-md border border-border bg-muted/30 p-2">
      {d ? (
        <dl className="space-y-1">
          <Row k="holder" v={d.holderName || "—"} />
          <Row k="account type" v={d.accountType ?? "—"} />
          <Row k="account number" v={d.accountNumber} />
          <Row k="routing number" v={d.routingNumber} />
          <Row k="debit amount" v={usd(d.amount)} />
          <p className="pt-1 text-muted-foreground">
            This reveal is recorded in the bank-data audit trail. Do not store these numbers outside
            your bank portal.
          </p>
        </dl>
      ) : open ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (e.g. manual ACH origination)"
            className="min-w-[220px] flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-xs text-foreground outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={reason.trim().length < 3 || mutation.isPending}
            onClick={() => mutation.mutate()}
            className="inline-flex h-8 items-center rounded-md border border-input px-3 text-xs font-medium text-foreground disabled:opacity-50"
          >
            {mutation.isPending ? "Decrypting…" : "Confirm reveal"}
          </button>
          {mutation.error ? (
            <span className="text-destructive">{(mutation.error as Error).message}</span>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground">
            Full account and routing numbers are encrypted at rest.
          </span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-8 items-center rounded-md border border-input px-3 text-xs font-medium text-foreground"
          >
            Reveal ACH details
          </button>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-muted-foreground">{k}</dt>
      <dd className="break-all text-foreground">{v}</dd>
    </div>
  );
}



function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5 shadow-soft">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-bold text-foreground">{value}</p>
    </div>
  );
}
