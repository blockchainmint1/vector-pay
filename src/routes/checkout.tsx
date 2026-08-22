import { createFileRoute, useSearch } from "@tanstack/react-router";
import { PageHeader } from "@/components/site/PageHeader";
import { CheckoutFlow } from "@/components/site/CheckoutFlow";


type CheckoutSearch = {
  reference?: string | undefined;
  order_id?: string | undefined;
  side?: string | undefined;
  usd_amount?: string | undefined;
  account_ref?: string | undefined;
};


export const Route = createFileRoute("/checkout")({
  validateSearch: (search: Record<string, unknown>): CheckoutSearch => ({
    reference: typeof search['reference'] === "string" ? search['reference'] : undefined,
    order_id: typeof search['order_id'] === "string" ? search['order_id'] : undefined,
    side: typeof search['side'] === "string" ? search['side'] : undefined,
    usd_amount: typeof search['usd_amount'] === "string" ? search['usd_amount'] : undefined,
    account_ref: typeof search['account_ref'] === "string" ? search['account_ref'] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Secure Checkout — VectorPay LLC" },
      {
        name: "description",
        content:
          "Complete your VectorPay order by verifying your bank account and authorizing the payment.",
      },
      { property: "og:title", content: "Secure Checkout — VectorPay LLC" },
      {
        property: "og:description",
        content: "Verify your bank account and authorize your VectorPay payment.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const search = useSearch({ from: "/checkout" });
  const reference = search.reference ?? search.order_id ?? null;
  const amount = search.usd_amount ? Number(search.usd_amount) : null;

  return (
    <>
      <PageHeader
        badge="Secure Payment Authorization"
        title="Complete your payment"
        subtitle="Verify your bank account and authorize the debit to finalize this order."
      />

      <section className="bg-background py-16">
        <div className="container mx-auto max-w-xl px-4">
          <Card>
            <h2 className="text-lg font-semibold text-foreground">Order summary</h2>
            <dl className="mt-5 space-y-3 text-sm">
              <Row label="Reference" value={reference ?? "—"} />
              <Row label="Account" value={search.account_ref ?? "—"} />
              <Row
                label="Amount"
                value={
                  amount !== null && Number.isFinite(amount)
                    ? new Intl.NumberFormat("en-US", {
                        style: "currency",
                        currency: "USD",
                      }).format(amount)
                    : "—"
                }
              />
            </dl>

            <div className="mt-8 rounded-md border border-border bg-muted/40 p-5">
              <h3 className="text-sm font-semibold text-foreground">Bank verification</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                Bank account verification and payment authorization for this order are being
                enabled. Your wallet provider will keep you updated on the order status.
              </p>
              <button
                type="button"
                disabled
                className="bg-gradient-primary mt-5 inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background opacity-60"
              >
                Connect bank account
              </button>
            </div>

            <p className="mt-6 text-xs text-muted-foreground">
              VectorPay LLC is a FinCEN-registered Money Services Business. Payments are processed
              via ACH debit from the verified account. Never share your credentials with anyone.
            </p>
          </Card>
        </div>
      </section>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border pb-3 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground">{value}</dd>
    </div>
  );
}
