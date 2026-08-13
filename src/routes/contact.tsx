import { createFileRoute } from "@tanstack/react-router";
import { Clock, Mail, MapPin } from "lucide-react";

import { ContactForm } from "@/components/site/ContactForm";
import { Card, IconTile, PageHeader, Section } from "@/components/site/PageHeader";

const title = "Contact VectorPay — Merchant Support & Compliance";
const description =
  "Contact VectorPay LLC about terminals, card-present processing, and bank payments. Merchant support at support@vector-pay.com, compliance at compliance@vector-pay.com.";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <>
      <PageHeader
        title="Get in Touch"
        subtitle="Tell us about the business. We will come back with a decision or a short list of what else we need."
      />

      <Section>
        <div className="grid gap-8 lg:grid-cols-3">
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
                  {
                    name: "phone",
                    label: "Phone Number (Optional)",
                    type: "tel",
                    maps: "phone",
                    required: false,
                  },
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
              <h2 className="mt-5 text-lg font-bold text-foreground">Registered Address</h2>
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
              <h2 className="mt-5 text-lg font-bold text-foreground">Email</h2>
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
              <h2 className="mt-5 text-lg font-bold text-foreground">Hours</h2>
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
