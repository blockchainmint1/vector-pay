import { createFileRoute } from "@tanstack/react-router";

import { Card, LegalBody, LegalSection, PageHeader } from "@/components/site/PageHeader";

const title = "Legal Notice — VectorPay LLC Site Operator";
const description =
  "Site operator identification for VectorPay LLC, including Montana filing details, registered agent, service of process, and permitted website use.";

export const Route = createFileRoute("/legal-notice")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: LegalNoticePage,
});

const rows: Array<[string, string]> = [
  ["Operator", "VectorPay LLC"],
  ["Form", "Domestic Limited Liability Company, manager managed"],
  ["Jurisdiction", "State of Montana, United States"],
  ["Company file number", "C1581254"],
  ["FinCEN MSB registration", "31000314930359"],
  ["Registration date", "November 5, 2025"],
  ["Annual report due", "April 15, 2027"],
];

function LegalNoticePage() {
  return (
    <>
      <PageHeader
        title="Legal Notice"
        subtitle="Site operator identification and terms of website use"
      />

      <LegalBody>
        <Card>
          <h2 className="text-base font-bold text-foreground">Site Operator</h2>
          <dl className="mt-4 divide-y divide-border">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-3">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-right text-sm font-semibold text-foreground">{value}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">Registered office</dt>
              <dd className="text-right text-sm font-semibold text-foreground">
                1001 S Main St # 11903
                <br />
                Kalispell, MT 59901-1498
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">Registered agent</dt>
              <dd className="text-right text-sm font-semibold text-foreground">
                Registered Agents Inc. (F060824)
                <br />
                1001 S Main Street, Ste 500
                <br />
                Kalispell, MT 59901
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">Compliance officer</dt>
              <dd className="text-right text-sm font-semibold text-foreground">Paige Lunn</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 py-3">
              <dt className="text-sm text-muted-foreground">Contact</dt>
              <dd className="text-right text-sm font-semibold text-foreground">
                <a className="text-accent" href="mailto:compliance@vector-pay.com">
                  compliance@vector-pay.com
                </a>
              </dd>
            </div>
          </dl>
        </Card>

        <LegalSection title="Service of Process">
          <p>
            Legal process may be served on our commercial registered agent, Registered Agents Inc.,
            at the Kalispell address above. Written legal notices may also be sent to VectorPay LLC,
            Attention: Legal, at the registered office address.
          </p>
        </LegalSection>

        <LegalSection title="Intellectual Property">
          <p>
            The VectorPay name, logo, site design, text, and graphics are the property of VectorPay
            LLC and are protected by U.S. and international copyright and trademark law. You may not
            reproduce, distribute, or create derivative works from this material without written
            permission, except for ordinary personal or internal business reference.
          </p>
        </LegalSection>

        <LegalSection title="Permitted Website Use">
          <p>
            You may not attempt to gain unauthorized access to any part of this website or the
            merchant portal, probe or scan for vulnerabilities, interfere with service availability,
            scrape content by automated means, or use the site in violation of applicable law. Portal
            access attempts are logged and monitored.
          </p>
        </LegalSection>

        <LegalSection title="Accuracy of Content">
          <p>
            We take reasonable care to keep this website accurate and current, but we make no
            warranty as to its completeness. Registration details shown above reflect the public
            record of the Montana Secretary of State as of the date last updated.
          </p>
        </LegalSection>
      </LegalBody>
    </>
  );
}
