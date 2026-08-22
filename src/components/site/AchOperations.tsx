import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  exportNachaBatch,
  listAchAccessLog,
  listAchExportQueue,
} from "@/lib/ach/ach.functions";

const usd = (v: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(v);

/** ACH batch export (NACHA file) + the reveal/export audit trail. */
export function AchOperations() {
  const queryClient = useQueryClient();
  const queue = useServerFn(listAchExportQueue);
  const exportBatch = useServerFn(exportNachaBatch);
  const log = useServerFn(listAchAccessLog);

  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [effectiveDays, setEffectiveDays] = useState(1);
  const [markSubmitted, setMarkSubmitted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastBatch, setLastBatch] = useState<{
    fileName: string;
    entryCount: number;
    totalUsd: number;
    effectiveDate: string;
    batchNumber: number;
  } | null>(null);

  const queueQuery = useQuery({ queryKey: ["ach-queue"], queryFn: () => queue() });
  const logQuery = useQuery({ queryKey: ["ach-log"], queryFn: () => log() });

  const orders = queueQuery.data?.orders ?? [];
  const ids = orders.filter((o) => selected[o.id]).map((o) => o.id);
  const total = orders.filter((o) => selected[o.id]).reduce((a, o) => a + o.amount, 0);

  const exportMutation = useMutation({
    mutationFn: () => exportBatch({ data: { ids, effectiveDays, markSubmitted } }),
    onSuccess: (res) => {
      setError(null);
      setSelected({});
      setLastBatch({
        fileName: res.fileName,
        entryCount: res.entryCount,
        totalUsd: res.totalUsd,
        effectiveDate: res.effectiveDate,
        batchNumber: res.batchNumber,
      });
      const blob = new Blob([res.content], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.fileName;
      a.click();
      URL.revokeObjectURL(url);
      queryClient.invalidateQueries({ queryKey: ["ach-queue"] });
      queryClient.invalidateQueries({ queryKey: ["ach-log"] });
      queryClient.invalidateQueries({ queryKey: ["crypto-transactions"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <div className="mt-10 rounded-lg border border-border bg-card shadow-soft">
      <div className="border-b border-border p-6">
        <h2 className="text-lg font-semibold text-foreground">ACH batch export</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Authorized bank debits that have not yet been sent to the bank. Select the orders to
          include and download a NACHA file for upload to your ODFI.
        </p>
      </div>

      <div className="p-6">
        {queueQuery.data && !queueQuery.data.configured ? (
          <div className="mb-5 rounded-md border border-gold/40 bg-gold/5 p-4 text-xs text-foreground">
            <p className="font-medium">Originator details not configured yet.</p>
            <p className="mt-1 text-muted-foreground">
              Add these values before exporting: {queueQuery.data.missingSecrets.join(", ")}. Until
              then, use “Reveal ACH details” on an order to process it manually.
            </p>
          </div>
        ) : null}

        {error ? (
          <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        {lastBatch ? (
          <p className="mb-4 rounded-md border border-accent/40 bg-accent/5 p-3 text-xs text-foreground">
            Batch {lastBatch.batchNumber} created — {lastBatch.entryCount} entries,{" "}
            {usd(lastBatch.totalUsd)}, effective {lastBatch.effectiveDate}. Downloaded as{" "}
            <span className="font-mono">{lastBatch.fileName}</span>.
          </p>
        ) : null}

        {queueQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading queue…</p>
        ) : orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No authorized bank debits are waiting for export.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={ids.length === orders.length}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? Object.fromEntries(orders.map((o) => [o.id, true]))
                              : {},
                          )
                        }
                      />
                    </th>
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">Customer</th>
                    <th className="px-3 py-2">Bank</th>
                    <th className="px-3 py-2">Debit</th>
                    <th className="px-3 py-2">Risk</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id} className="border-t border-border">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={Boolean(selected[o.id])}
                          onChange={(e) =>
                            setSelected({ ...selected, [o.id]: e.target.checked })
                          }
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-foreground">
                        {o.reference || "—"}
                      </td>
                      <td className="px-3 py-2 text-foreground">{o.customer}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {o.institution ?? "—"}
                        {o.mask ? ` ••${o.mask}` : ""}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-foreground">
                        {usd(o.amount)}
                        <span className="block text-xs text-muted-foreground">{o.asset}</span>
                      </td>
                      <td className="px-3 py-2 text-xs capitalize text-muted-foreground">
                        {o.risk ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{o.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-end gap-4">
              <label className="block text-xs">
                <span className="mb-1.5 block font-medium text-muted-foreground">
                  Effective date
                </span>
                <select
                  value={effectiveDays}
                  onChange={(e) => setEffectiveDays(Number(e.target.value))}
                  className="h-9 rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus:border-accent"
                >
                  <option value={0}>Today</option>
                  <option value={1}>Next banking day</option>
                  <option value={2}>2 banking days</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={markSubmitted}
                  onChange={(e) => setMarkSubmitted(e.target.checked)}
                />
                Mark included orders as debit submitted
              </label>
              <div className="ml-auto flex items-center gap-4">
                <span className="text-xs text-muted-foreground">
                  {ids.length} selected · {usd(total)}
                </span>
                <button
                  type="button"
                  disabled={ids.length === 0 || exportMutation.isPending}
                  onClick={() => exportMutation.mutate()}
                  className="bg-gradient-primary inline-flex h-10 items-center rounded-md px-4 text-sm font-semibold text-background disabled:opacity-50"
                >
                  {exportMutation.isPending ? "Building…" : "Download NACHA file"}
                </button>
              </div>
            </div>
          </>
        )}

        <details className="mt-6 text-xs">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Bank-data audit trail
          </summary>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {(logQuery.data ?? []).length === 0 ? (
              <li>No bank data has been revealed or exported yet.</li>
            ) : (
              (logQuery.data ?? []).map((entry) => (
                <li key={entry.id}>
                  {new Date(entry.created_at).toLocaleString()} — {entry.action.replace(/_/g, " ")}
                  {entry.reference ? ` · ${entry.reference}` : ""}
                  {typeof entry.detail?.["reason"] === "string"
                    ? ` · “${entry.detail["reason"] as string}”`
                    : ""}
                  {typeof entry.detail?.["file_name"] === "string"
                    ? ` · ${entry.detail["file_name"] as string}`
                    : ""}
                </li>
              ))
            )}
          </ul>
        </details>
      </div>
    </div>
  );
}
