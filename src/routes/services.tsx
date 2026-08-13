import { createFileRoute } from "@tanstack/react-router";
import { Check, X } from "lucide-react";

import { ContactForm } from "@/components/site/ContactForm";
import { Card, PageHeader, Section } from "@/components/site/PageHeader";

const title = "Services & Pricing — VectorPay Terminal, $499 One Time";
const description =
  "The VectorPay Terminal is $499 one time with a $19/month subscription billed annually at $228. No per-transaction fee, no percentage of sale, no chargeback fees, instant settlement.";

export const Route = createFileRoute("/services")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: ServicesPage,
});

const included = [
  "Chip, contactless, magstripe, and mobile wallet acceptance",
  "Encryption keys injected before shipment",
  "Tip prompt, signature capture, and offline store-and-forward",
  "Emailed and printed receipts",
  "One year hardware warranty with advance replacement",
];

const feeRows: Array<[string, string]> = [
  ["Per-transaction processing fee", "None"],
  ["Percentage of sale", "None"],
  ["Chargebacks", "None"],
  ["Chargeback fees", "None"],
  ["Settlement", "Instant"],
  ["Monthly account fee", "None"],
  ["Early termination fee", "None"],
];

const supported = [
  "Retail, grocery, and specialty stores",
  "Restaurants, cafes, bars, and food trucks",
  "Salons, barbers, and personal care",
  "Trades — HVAC, plumbing, electrical",
  "Auto repair, tire, and detailing",
  "Veterinary, dental, and medical offices",
  "Professional services and consultancies",
];

const restricted = [
  "Money transmission and payment aggregation",
  "Gambling, sports betting, and lotteries",
  "Firearms, ammunition, and explosives",
  "Cannabis and controlled substances",
  "Adult content and services",
  "Debt collection and payday lending",
];

function ServicesPage() {
  return (
    <>
      <PageHeader
        badge="Card Present &amp; Bank Payments"
        title="Services"
        subtitle="Everything a U.S. merchant needs to take payments at the counter and get funded quickly"
      />

      <Section>
        <div className="grid gap-8 lg:grid-cols-2">
          <Card>
            <p className="text-sm font-semibold tracking-wide text-accent uppercase">The Terminal</p>
            <h2 className="mt-3 text-2xl font-bold text-foreground">VectorPay Terminal</h2>
            <p className="mt-2 text-4xl font-bold text-foreground">$499</p>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              One countertop unit, purchased outright and shipped configured to your merchant
              account. Ethernet and Wi-Fi, integrated PIN pad, thermal receipt printer.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Leasing is not offered. Title passes to you on delivery, so there is nothing to return
              and no early termination fee if you leave.
            </p>
          </Card>

          <Card>
            <h2 className="text-2xl font-bold text-foreground">Included</h2>
            <ul className="mt-4 space-y-3">
              {included.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-muted-foreground">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </Section>

      <Section className="bg-secondary/40">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">Pricing</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Flat rate. You buy the terminal once, pay one annual subscription, and keep the full
            amount of every sale.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <Card>
            <h3 className="text-lg font-bold text-foreground">Hardware</h3>
            <p className="mt-2 text-4xl font-bold text-foreground">$499</p>
            <p className="mt-3 text-sm text-muted-foreground">
              One-time purchase. The terminal is yours.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              No lease, no rental line, nothing to return if you leave.
            </p>
          </Card>
          <Card>
            <h3 className="text-lg font-bold text-foreground">Subscription</h3>
            <p className="mt-2 text-4xl font-bold text-foreground">
              $19
              <span className="text-base font-medium text-muted-foreground">/month</span>
            </p>
            <p className="mt-3 text-sm text-muted-foreground">$228 billed annually.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Covers processing, gateway, portal access, and support.
            </p>
          </Card>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <Card className="p-0 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-secondary">
                <tr>
                  <th className="px-6 py-3 text-left font-semibold text-foreground">Item</th>
                  <th className="px-6 py-3 text-right font-semibold text-foreground">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {feeRows.map(([item, cost]) => (
                  <tr key={item}>
                    <td className="px-6 py-3 text-muted-foreground">{item}</td>
                    <td className="px-6 py-3 text-right font-semibold text-foreground">{cost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card>
            <h3 className="text-lg font-bold text-foreground">First year, in full</h3>
            <dl className="mt-4 divide-y divide-border">
              <div className="flex items-baseline justify-between py-3">
                <dt className="text-sm text-muted-foreground">Terminal, one time</dt>
                <dd className="text-sm font-semibold text-foreground">$499</dd>
              </div>
              <div className="flex items-baseline justify-between py-3">
                <dt className="text-sm text-muted-foreground">Subscription, year one</dt>
                <dd className="text-sm font-semibold text-foreground">$228</dd>
              </div>
              <div className="flex items-baseline justify-between py-3">
                <dt className="text-base font-bold text-foreground">Total first year</dt>
                <dd className="text-base font-bold text-foreground">$727</dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-muted-foreground">$228 per year thereafter.</p>
            <p className="mt-4 text-xs text-muted-foreground">
              Pricing shown is for standard risk merchants. Final terms and limits are stated in
              your merchant agreement at approval.
            </p>
          </Card>
        </div>
      </Section>

      <Section>
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">
            Industries We Underwrite
          </h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <Card>
            <h3 className="text-lg font-bold text-foreground">Supported</h3>
            <ul className="mt-4 space-y-3">
              {supported.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-muted-foreground">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h3 className="text-lg font-bold text-foreground">Restricted</h3>
            <ul className="mt-4 space-y-3">
              {restricted.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-muted-foreground">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </Section>

      <Section className="bg-secondary/40">
        <div className="mx-auto max-w-3xl">
          <div className="text-center">
            <h2 className="text-3xl font-bold text-foreground md:text-4xl">Order a Terminal</h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Tell us about the business and we will follow up with an application and next steps.
              $499 one-time for the terminal, $228 per year, no processing fees.
            </p>
          </div>
          <Card className="mt-10">
            <ContactForm
              formType="terminal_request"
              submitLabel="Request a Terminal"
              fields={[
                { name: "fullName", label: "Full Name", maps: "name" },
                { name: "businessName", label: "Business Name", maps: "businessName" },
                { name: "email", label: "Email Address", type: "email", maps: "email" },
                { name: "phone", label: "Phone Number", type: "tel", maps: "phone" },
                { name: "terminals", label: "Number of Terminals", type: "number" },
                { name: "message", label: "Message", type: "textarea", maps: "message" },
              ]}
            />
          </Card>
        </div>
      </Section>
    </>
  );
}
