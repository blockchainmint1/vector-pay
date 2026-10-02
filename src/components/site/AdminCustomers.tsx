import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { listCustomersAdmin } from "@/lib/account/account.functions";

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

export function AdminCustomers() {
  const fetch = useServerFn(listCustomersAdmin);
  const q = useQuery({ queryKey: ["admin-customers"], queryFn: () => fetch() });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const list = (q.data ?? []).filter((c) =>
    !search || `${c.name} ${c.email} ${c.wallets.map((w) => w.ref).join(" ")}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="mt-8 rounded-lg border border-border bg-card p-6 shadow-soft">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-foreground">Customers</h2>
          <p className="text-sm text-muted-foreground">VectorPay accounts with their banks, linked wallets and orders.</p>
        </div>
        <input
          placeholder="Search name, email, wallet ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-64 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
        />
      </div>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.error ? (
        <p className="text-sm text-destructive">{(q.error as Error).message}</p>
      ) : !list.length ? <p className="text-sm text-muted-foreground">No customers yet.</p> : (
        <div className="divide-y divide-border">
          {list.map((c) => (
            <div key={c.userId} className="py-3">
              <button onClick={() => setOpen(open === c.userId ? null : c.userId)} className="flex w-full flex-wrap justify-between gap-2 text-left">
                <div>
                  <p className="text-sm font-semibold text-foreground">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.email}</p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {c.wallets.length} wallet{c.wallets.length === 1 ? "" : "s"} · {c.banks.length} bank{c.banks.length === 1 ? "" : "s"} · {c.orders.length} order{c.orders.length === 1 ? "" : "s"}
                </p>
              </button>
              {open === c.userId && (
                <div className="mt-3 grid gap-3 rounded-md bg-muted/40 p-3 text-xs text-muted-foreground md:grid-cols-3">
                  <div>
                    <p className="mb-1 font-semibold text-foreground">Address</p>
                    <p>{c.address}</p>
                    <p className="mt-2 mb-1 font-semibold text-foreground">Banks</p>
                    {c.banks.map((b, i) => <p key={i}>{b.institution ?? "Bank"} {b.subtype} •••• {b.mask}{b.is_default ? " (default)" : ""}</p>)}
                  </div>
                  <div>
                    <p className="mb-1 font-semibold text-foreground">Wallets</p>
                    {c.wallets.length ? c.wallets.map((w, i) => <p key={i} className="break-all">{w.wallet}: {w.ref}</p>) : <p>None</p>}
                  </div>
                  <div>
                    <p className="mb-1 font-semibold text-foreground">Orders</p>
                    {c.orders.slice(0, 20).map((o) => (
                      <p key={o.id}>{o.direction === "cashout" ? "Sell" : "Buy"} {o.asset} {usd(Number(o.usd_amount))} · {o.status} · {o.external_reference}</p>
                    ))}
                    {!c.orders.length && <p>None</p>}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
