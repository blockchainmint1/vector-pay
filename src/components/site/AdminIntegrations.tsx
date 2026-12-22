import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  createApiClient,
  deleteApiClient,
  deleteFeeTier,
  listApiClients,
  listFeeTiers,
  setApiClientActive,
  upsertFeeTier,
} from "@/lib/partner.functions";

const inputClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

const emptyTier = { accountRef: "", label: "", feeBps: "", discountBps: "", notes: "" };

export function AdminIntegrations() {
  const queryClient = useQueryClient();
  const tiers = useServerFn(listFeeTiers);
  const saveTier = useServerFn(upsertFeeTier);
  const removeTier = useServerFn(deleteFeeTier);
  const clients = useServerFn(listApiClients);
  const addClient = useServerFn(createApiClient);
  const toggleClient = useServerFn(setApiClientActive);
  const removeClient = useServerFn(deleteApiClient);

  const [tierForm, setTierForm] = useState(emptyTier);
  const [clientForm, setClientForm] = useState({ name: "", callbackUrl: "" });
  const [clientPage, setClientPage] = useState(0);
  const [issued, setIssued] = useState<{ apiKey: string; callbackSecret: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tiersQuery = useQuery({ queryKey: ["fee-tiers"], queryFn: () => tiers() });
  const clientsQuery = useQuery({ queryKey: ["api-clients"], queryFn: () => clients() });

  const tierMutation = useMutation({
    mutationFn: (values: typeof emptyTier) =>
      saveTier({
        data: {
          accountRef: values.accountRef,
          label: values.label,
          feeBps: Number(values.feeBps || 0),
          discountBps: Number(values.discountBps || 0),
          notes: values.notes,
        },
      }),
    onSuccess: () => {
      setTierForm(emptyTier);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["fee-tiers"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const tierDelete = useMutation({
    mutationFn: (id: string) => removeTier({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["fee-tiers"] }),
  });

  const clientMutation = useMutation({
    mutationFn: () => addClient({ data: clientForm }),
    onSuccess: (result) => {
      setIssued({ apiKey: result.apiKey, callbackSecret: result.callbackSecret });
      setClientForm({ name: "", callbackUrl: "" });
      queryClient.invalidateQueries({ queryKey: ["api-clients"] });
    },
    onError: (err: Error) => setError(err.message),
  });

  const clientToggle = useMutation({
    mutationFn: (vars: { id: string; active: boolean }) => toggleClient({ data: vars }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["api-clients"] }),
  });

  const clientDelete = useMutation({
    mutationFn: (id: string) => removeClient({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["api-clients"] }),
  });

  const tierRows = tiersQuery.data ?? [];
  const clientRows = clientsQuery.data ?? [];
  const clientPages = Math.max(1, Math.ceil(clientRows.length / CLIENT_PAGE_SIZE));
  const clientPageNow = Math.min(clientPage, clientPages - 1);
  const clientPageRows = clientRows.slice(clientPageNow * CLIENT_PAGE_SIZE, (clientPageNow + 1) * CLIENT_PAGE_SIZE);

  return (
    <div className="mt-12 grid gap-8 lg:grid-cols-2">
      <div className="rounded-lg border border-border bg-card p-6 shadow-soft">
        <h2 className="text-lg font-semibold text-foreground">Fee &amp; discount tiers</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Our margin per account reference, in basis points. Applied automatically to every order
          received through the partner API.
        </p>

        <form
          className="mt-5 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            tierMutation.mutate(tierForm);
          }}
        >
          <Field label="Account reference">
            <input
              required
              value={tierForm.accountRef}
              onChange={(e) => setTierForm({ ...tierForm, accountRef: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Label (optional)">
            <input
              value={tierForm.label}
              onChange={(e) => setTierForm({ ...tierForm, label: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Fee (bps)">
            <input
              required
              type="number"
              min="0"
              max="10000"
              value={tierForm.feeBps}
              onChange={(e) => setTierForm({ ...tierForm, feeBps: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Discount (bps)">
            <input
              type="number"
              min="0"
              max="10000"
              value={tierForm.discountBps}
              onChange={(e) => setTierForm({ ...tierForm, discountBps: e.target.value })}
              className={inputClass}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Notes">
              <input
                value={tierForm.notes}
                onChange={(e) => setTierForm({ ...tierForm, notes: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          <button
            type="submit"
            disabled={tierMutation.isPending}
            className="bg-gradient-primary sm:col-span-2 inline-flex h-11 items-center justify-center rounded-md text-sm font-semibold text-background shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {tierMutation.isPending ? "Saving…" : "Save tier"}
          </button>
        </form>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2">Fee</th>
                <th className="px-3 py-2">Discount</th>
                <th className="px-3 py-2">Net</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {tierRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                    No tiers configured.
                  </td>
                </tr>
              ) : (
                tierRows.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <span className="block text-foreground">{row.account_ref}</span>
                      {row.label ? (
                        <span className="text-xs text-muted-foreground">{row.label}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{row.fee_bps} bps</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.discount_bps} bps</td>
                    <td className="px-3 py-2 font-medium text-foreground">
                      {Math.max(0, row.fee_bps - row.discount_bps)} bps
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => tierDelete.mutate(row.id)}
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

      <div className="rounded-lg border border-border bg-card p-6 shadow-soft">
        <h2 className="text-lg font-semibold text-foreground">Partner API access</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Issue a key for a partner wallet. The key and callback signing secret are shown once —
          copy them now.
        </p>

        <form
          className="mt-5 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            clientMutation.mutate();
          }}
        >
          <Field label="Partner name">
            <input
              required
              value={clientForm.name}
              onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Status callback URL (optional)">
            <input
              type="url"
              placeholder="https://partner.example.com/hooks/vectorpay"
              value={clientForm.callbackUrl}
              onChange={(e) => setClientForm({ ...clientForm, callbackUrl: e.target.value })}
              className={inputClass}
            />
          </Field>
          <button
            type="submit"
            disabled={clientMutation.isPending}
            className="inline-flex h-11 w-full items-center justify-center rounded-md border border-input text-sm font-semibold text-foreground transition-colors hover:bg-accent/10 disabled:opacity-60"
          >
            {clientMutation.isPending ? "Issuing…" : "Issue API key"}
          </button>
        </form>

        {issued ? (
          <div className="mt-5 rounded-md border border-accent/40 bg-accent/5 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              API key
            </p>
            <code className="mt-1 block break-all text-sm text-foreground">{issued.apiKey}</code>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Callback signing secret
            </p>
            <code className="mt-1 block break-all text-sm text-foreground">
              {issued.callbackSecret}
            </code>
            <button
              onClick={() => setIssued(null)}
              className="mt-3 text-xs font-medium text-muted-foreground hover:underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Partner</th>
                <th className="px-3 py-2">Key</th>
                <th className="px-3 py-2">Last used</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {clientRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                    No partner keys issued.
                  </td>
                </tr>
              ) : (
                clientPageRows.map((row) => (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <span className="block text-foreground">{row.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {row.active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                      vp_live_{row.key_prefix}…
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {row.last_used_at ? new Date(row.last_used_at).toLocaleString() : "—"}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button
                        onClick={() => clientToggle.mutate({ id: row.id, active: !row.active })}
                        className="text-xs font-medium text-foreground hover:underline"
                      >
                        {row.active ? "Disable" : "Enable"}
                      </button>
                      <button
                        onClick={() => clientDelete.mutate(row.id)}
                        className="ml-3 text-xs font-medium text-destructive hover:underline"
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
        {clientRows.length > CLIENT_PAGE_SIZE ? (
          <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              {clientPageNow * CLIENT_PAGE_SIZE + 1}–{Math.min((clientPageNow + 1) * CLIENT_PAGE_SIZE, clientRows.length)} of{" "}
              {clientRows.length}
            </span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                disabled={clientPageNow === 0}
                onClick={() => setClientPage(clientPageNow - 1)}
                className="rounded-md border border-input px-3 py-1.5 font-medium text-foreground hover:bg-accent/10 disabled:opacity-40"
              >
                Previous
              </button>
              <span>
                Page {clientPageNow + 1} of {clientPages}
              </span>
              <button
                type="button"
                disabled={clientPageNow >= clientPages - 1}
                onClick={() => setClientPage(clientPageNow + 1)}
                className="rounded-md border border-input px-3 py-1.5 font-medium text-foreground hover:bg-accent/10 disabled:opacity-40"
              >
                Next
              </button>
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const CLIENT_PAGE_SIZE = 10;
