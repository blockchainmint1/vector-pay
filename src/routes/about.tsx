import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle, Clock, Mail, MapPin } from "lucide-react";

import { ContactForm } from "@/components/site/ContactForm";
import { Card, IconTile, PageHeader, Section } from "@/components/site/PageHeader";

const title = "About VectorPay LLC — Montana FinCEN Registered MSB";
const description =
  "VectorPay LLC is a Montana limited liability company and FinCEN Registered Money Services Business supplying payment acceptance to United States merchants.";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: AboutPage,
});

const entityRows: Array<[string, string]> = [
  ["Legal name", "VectorPay LLC"],
  ["Company file number", "C1581254"],
  ["FinCEN MSB registration", "31000314930359"],
  ["Entity type", "Domestic Limited Liability Company"],
  ["Registration date", "November 5, 2025"],
  ["Status", "Active — Good Standing"],
  ["Managed by", "Manager"],
  ["Annual report due", "April 15, 2027"],
];

function AboutPage() {
  return (
    <>
      <PageHeader
        badge={
          <>
            <CheckCircle className="h-4 w-4 text-gold" />
            Active &amp; In Good Standing
          </>
        }
        title="About VectorPay"
        subtitle="A Montana limited liability company supplying payment acceptance to United States merchants"
      />

      <Section>
        <div className="grid gap-8 lg:grid-cols-2">
          <Card>
            <h2 className="text-2xl font-bold text-foreground">Entity of Record</h2>
            <dl className="mt-4 divide-y divide-border">
              {entityRows.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 py-3">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-semibold text-foreground">{value}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-muted-foreground">Principal address</dt>
                <dd className="text-right text-sm font-semibold text-foreground">
                  1001 S Main St # 11903
                  <br />
                  Kalispell, MT 59901-1498
                </dd>
              </div>
            </dl>
          </Card>

          <div className="space-y-6">
            <Card>
              <h2 className="text-2xl font-bold text-foreground">What We Do</h2>
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
                <p>
                  VectorPay supplies payment acceptance hardware and gateway services to U.S.
                  merchants. We enable merchants to accept card present and bank account payments
                  from their own customers, and we settle those funds to the merchant's business
                  bank account.
                </p>
                <p>
                  VectorPay LLC is registered with the U.S. Department of the Treasury's Financial
                  Crimes Enforcement Network (FinCEN) as a Money Services Business (MSB), under MSB
                  Registration Number 31000314930359. VectorPay LLC's FinCEN registration includes
                  money transmission activities and reflects the company's registration under
                  applicable federal Bank Secrecy Act requirements.
                </p>
                <p>
                  VectorPay is committed to maintaining a secure, compliant financial platform and
                  operating in accordance with applicable federal and state laws and regulations.
                  Services are offered only in jurisdictions where VectorPay is authorized or
                  otherwise permitted to conduct such activities. Availability of specific products
                  and services may vary by jurisdiction.
                </p>
                <p>
                  Registration with FinCEN does not constitute certification, endorsement, or
                  approval of VectorPay LLC by FinCEN or the U.S. Department of the Treasury.
                </p>
              </div>
            </Card>

            <Card>
              <h3 className="text-lg font-bold text-foreground">What we do not do</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                VectorPay is not a bank. We do not accept deposits, and funds processed through our
                services are not insured by the FDIC. We do not provide lending or investment
                services.
              </p>
            </Card>
          </div>
        </div>
      </Section>

      <Section className="bg-secondary/40">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">Compliance Program</h2>
          <div className="mt-5 space-y-4 text-sm leading-relaxed text-muted-foreground">
            <p>
              As a registered Money Services Business, VectorPay maintains a written
              anti-money-laundering program under the Bank Secrecy Act, including internal controls,
              independent review, and ongoing employee training. Paige Lunn serves as our designated
              Compliance Officer and may be reached at{" "}
              <a className="font-medium text-accent" href="mailto:compliance@vector-pay.com">
                compliance@vector-pay.com
              </a>
              .
            </p>
            <p>
              Every merchant is underwritten before boarding, with entity verification, beneficial
              ownership collection at the 25% threshold, and sanctions screening of all related
              parties. Merchant activity is monitored against approved volume and ticket limits,
              material variances are reviewed, and suspicious activity is reported as required.
              Records are retained for a minimum of five years.
            </p>
          </div>
        </div>
      </Section>

      <Section>
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold text-foreground md:text-4xl">Get in Touch</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Tell us about the business. We will come back with a decision or a short list of what
            else we need.
          </p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card>
              <ContactForm
                formType="merchant_application"
                submitLabel="Contact VectorPay"
                note="Submitting this form does not create a processing relationship. Approval is subject to underwriting and sanctions screening."
                fields={[
                  {
                    name: "legalBusinessName",
                    label: "Legal Business Name",
                    maps: "businessName",
                  },
                  { name: "contactName", label: "Contact Name", maps: "name" },
                  { name: "email", label: "Email Address", type: "email", maps: "email" },
                  { name: "monthlyVolume", label: "Monthly Card Volume" },
                  {
                    name: "message",
                    label: "What does the business sell?",
                    type: "textarea",
                    maps: "message",
                  },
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
                VectorPay LLC
                <br />
                1001 S Main St # 11903
                <br />
                Kalispell, MT 59901-1498
                <br />
                United States
              </p>
            </Card>
            <Card>
              <IconTile>
                <Mail className="h-6 w-6" />
              </IconTile>
              <h3 className="mt-5 text-lg font-bold text-foreground">Email</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Merchant support
                <br />
                <a className="font-medium text-accent" href="mailto:support@vector-pay.com">
                  support@vector-pay.com
                </a>
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Compliance and legal
                <br />
                <a className="font-medium text-accent" href="mailto:compliance@vector-pay.com">
                  compliance@vector-pay.com
                </a>
              </p>
            </Card>
            <Card>
              <IconTile>
                <Clock className="h-6 w-6" />
              </IconTile>
              <h3 className="mt-5 text-lg font-bold text-foreground">Hours</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Monday to Friday
                <br />
                7:00 a.m. – 7:00 p.m. Mountain Time
              </p>
            </Card>
          </div>
        </div>
      </Section>
    </>
  );
}
