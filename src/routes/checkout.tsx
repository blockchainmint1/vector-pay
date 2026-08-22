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

  return (
    <>
      <PageHeader
        badge="Secure Payment Authorization"
        title="Complete your payment"
        subtitle="Verify your bank account and authorize the transfer to finalize this order."
      />

      <section className="bg-background py-16">
        <div className="container mx-auto max-w-xl px-4">
          <CheckoutFlow reference={reference} />
        </div>
      </section>
    </>
  );
}

