import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  Banknote,
  CheckCircle,
  CreditCard,
  FileText,
  LayoutDashboard,
  Mail,
  MapPin,
  Monitor,
  ShieldCheck,
  UserCheck,
  Zap,
} from "lucide-react";

import { ContactForm } from "@/components/site/ContactForm";
import { Card, IconTile, Section } from "@/components/site/PageHeader";

const title = "VectorPay LLC — Countertop Payment Terminals for U.S. Merchants";
const description =
  "VectorPay LLC is a FinCEN Registered Money Services Business supplying countertop terminals, card-present processing, verified bank payments, and instant settlement to United States merchants.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: Index,
});

const services = [
  {
    icon: Monitor,
    title: "Countertop Terminals",
    body: "Purchase your terminal outright. Chip, contactless, magstripe, and mobile wallets, shipped configured to your account.",
  },
  {
    icon: CreditCard,
    title: "Card Present Processing",
    body: "Competitive card-present rates with tip prompts, split tender, and offline store-and-forward when the network drops.",
  },
  {
    icon: Banknote,
    title: "Bank Payments",
    body: "Customers authorize a debit from their checking account, with ownership verified through Plaid before submission.",
  },
  {
    icon: LayoutDashboard,
    title: "Merchant Portal",
    body: "Batches, deposits, disputes, statements, terminal status, and user permissions in one place.",
  },
  {
    icon: Zap,
    title: "Instant Settlement",
    body: "Funds reach your business account immediately, instead of the 24 to 48 hours a traditional processor takes.",
  },
  {
    icon: FileText,
    title: "Virtual Terminal & Invoicing",
    body: "Take a payment over the phone or send an invoice with a secure pay link, from any browser.",
  },
];

const complianceCards = [
  {
    icon: BadgeCheck,
    title: "FinCEN Registered",
    body: "Registered with the Financial Crimes Enforcement Network (FinCEN) as a Money Services Business.",
  },
  {
    icon: ShieldCheck,
    title: "BSA/AML Program",
    body: "Customer identification, beneficial ownership collection, and sanctions screening under the Bank Secrecy Act.",
  },
  {
    icon: UserCheck,
    title: "Designated Compliance Officer",
    body: "Paige Lunn, Compliance Officer, is responsible for our BSA/AML program.",
  },
];

const registrationDetails = [
  ["MSB Registration No.", "31000314930359"],
  ["Company File No.", "C1581254"],
  ["Registration Date", "November 5, 2025"],
  ["Jurisdiction", "State of Montana"],
];

function Index() {
  return (
    <>
      <section className="relative flex min-h-screen items-center justify-center overflow-hidden pt-20">
        <div className="bg-gradient-hero absolute inset-0 z-0">
          <div className="absolute top-20 right-10 h-96 w-96 rounded-full bg-gold/10 blur-3xl" />
          <div className="absolute bottom-20 left-10 h-80 w-80 rounded-full bg-primary/20 blur-3xl" />
        </div>

        <div className="relative z-10 container mx-auto px-4 py-20">
          <div className="mx-auto max-w-3xl text-center text-background">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/20 px-4 py-2 backdrop-blur-sm">
              <CheckCircle className="h-4 w-4 text-gold" />
              <span className="text-sm font-medium whitespace-nowrap">FinCEN Registered MSB</span>
            </div>

            <h1 className="mb-6 text-5xl leading-tight font-bold md:text-6xl lg:text-7xl">
              Your Gateway to Modern <span className="text-gold">Payment</span> Acceptance
            </h1>

            <p className="mb-8 text-xl leading-relaxed text-background/90 md:text-2xl">
              VectorPay — for countertop terminals, card-present processing, verified bank payments,
              and instant settlement.
            </p>

            <div className="flex flex-col justify-center gap-4 sm:flex-row">
              <Link
                to="/services"
                className="inline-flex h-11 items-center justify-center rounded-md bg-gold px-8 text-sm font-semibold text-gold-foreground shadow-strong transition-transform duration-300 hover:scale-105"
              >
                Learn More
              </Link>
              <Link
                to="/contact"
                className="inline-flex h-11 items-center justify-center rounded-md border border-background/30 bg-background/10 px-8 text-sm font-semibold text-background backdrop-blur-sm transition-colors hover:bg-background/20"
              >
                Contact Us
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Section>
        <div id="services" className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">Our Services</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            VectorPay provides payment acceptance for in-person and invoiced sales, for single
            locations and multi-site operators.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => (
            <Card key={service.title}>
              <IconTile>
                <service.icon className="h-6 w-6" />
              </IconTile>
              <h3 className="mt-5 text-lg font-bold text-foreground">{service.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{service.body}</p>
            </Card>
          ))}
        </div>
      </Section>

      <Section className="bg-secondary/40">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/15 px-4 py-2 text-sm font-medium text-foreground">
            <CheckCircle className="h-4 w-4 text-gold" />
            Active &amp; In Good Standing
          </div>
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">FinCEN Registered MSB</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            VectorPay LLC is a FinCEN Registered Montana Money Services Business. We maintain the
            highest standards of operational integrity and merchant protection.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {complianceCards.map((item) => (
            <Card key={item.title}>
              <IconTile>
                <item.icon className="h-6 w-6" />
              </IconTile>
              <h3 className="mt-5 text-lg font-bold text-foreground">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </Card>
          ))}
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <Card>
            <h3 className="text-lg font-bold text-foreground">Registration Details</h3>
            <dl className="mt-4 divide-y divide-border">
              {registrationDetails.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 py-3">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-semibold text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card>
            <h3 className="text-lg font-bold text-foreground">Regulatory &amp; Compliance</h3>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                VectorPay LLC is registered with the U.S. Department of the Treasury's Financial
                Crimes Enforcement Network (FinCEN) as a Money Services Business (MSB).
              </p>
              <p>FinCEN MSB Registration Number: 31000314930359</p>
              <p>
                VectorPay LLC's FinCEN registration includes money transmission activities and
                reflects the company's registration under applicable federal Bank Secrecy Act
                requirements.
              </p>
              <p>
                VectorPay is committed to maintaining a secure, compliant financial platform and
                operating in accordance with applicable federal and state laws and regulations.
              </p>
              <p>
                Important: Services are offered only in jurisdictions where VectorPay is authorized
                or otherwise permitted to conduct such activities. Availability of specific products
                and services may vary by jurisdiction.
              </p>
            </div>
          </Card>
        </div>
      </Section>

      <Section>
        <div id="contact" className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">Get in Touch</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Interested in learning more about our services? Contact us today.
          </p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <ContactForm
                formType="enquiry"
                submitLabel="Contact VectorPay"
                fields={[
                  { name: "fullName", label: "Full Name", maps: "name" },
                  { name: "email", label: "Email Address", type: "email", maps: "email" },
                  { name: "businessName", label: "Business Name", maps: "businessName" },
                  {
                    name: "phone",
                    label: "Phone Number (Optional)",
                    type: "tel",
                    maps: "phone",
                    required: false,
                  },
                  { name: "message", label: "Message", type: "textarea", maps: "message" },
                ]}
              />
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <IconTile>
                <MapPin className="h-6 w-6" />
              </IconTile>
              <h3 className="mt-5 text-lg font-bold text-foreground">Registered Address</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                1001 S Main St # 11903
                <br />
                Kalispell, MT 59901
                <br />
                United States
              </p>
            </Card>
            <Card>
              <IconTile>
                <Mail className="h-6 w-6" />
              </IconTile>
              <h3 className="mt-5 text-lg font-bold text-foreground">Email Us</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Merchant support
                <br />
                <a className="font-medium text-accent" href="mailto:support@vector-pay.com">
                  support@vector-pay.com
                </a>
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Compliance
                <br />
                <a className="font-medium text-accent" href="mailto:compliance@vector-pay.com">
                  compliance@vector-pay.com
                </a>
              </p>
            </Card>
          </div>
        </div>
      </Section>

      <section className="bg-gradient-primary py-16">
        <div className="container mx-auto px-4 text-center">
          <h2 className="text-3xl font-bold text-background md:text-4xl">
            Ready to take payments?
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-background/90">
            Tell us what you sell and where. Decisions on complete applications are typically
            returned within two business days.
          </p>
          <Link
            to="/services"
            className="mt-8 inline-flex h-11 items-center justify-center rounded-md bg-gold px-8 text-sm font-semibold text-gold-foreground shadow-strong transition-transform duration-300 hover:scale-105"
          >
            View Services
          </Link>
        </div>
      </section>
    </>
  );
}
