import { createFileRoute } from "@tanstack/react-router";

import { LegalBody, LegalSection, PageHeader } from "@/components/site/PageHeader";

const title = "Legal Disclaimer — VectorPay LLC";
const description =
  "Important limitations on the information published by VectorPay LLC, including FinCEN registration, deposit insurance, pricing, and jurisdictional availability.";

export const Route = createFileRoute("/legal-disclaimer")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: LegalDisclaimerPage,
});

function LegalDisclaimerPage() {
  return (
    <>
      <PageHeader
        title="Legal Disclaimer"
        subtitle="Important limitations on the information published here"
      />

      <LegalBody>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Last Updated: August 12, 2026
        </p>

        <LegalSection title="No Professional Advice">
          <p>
            Information on this website is provided for general informational purposes about our
            services. It is not legal, tax, accounting, or compliance advice, and it should not be
            relied on as a substitute for advice from a qualified professional regarding your
            specific circumstances.
          </p>
        </LegalSection>

        <LegalSection title="Not a Bank, and Not a Deposit">
          <p>
            VectorPay LLC is not a bank and does not accept deposits. Funds processed through our
            services are not deposits and are not insured by the Federal Deposit Insurance
            Corporation or any other deposit insurance scheme. Payment processing and settlement are
            performed under applicable card network and NACHA rules.
          </p>
        </LegalSection>

        <LegalSection title="FinCEN Registration">
          <p>
            VectorPay LLC is registered with the U.S. Department of the Treasury's Financial Crimes
            Enforcement Network (FinCEN) as a Money Services Business (MSB), under MSB Registration
            Number 31000314930359. Registration with FinCEN does not constitute certification,
            endorsement, or approval of VectorPay LLC by FinCEN or the U.S. Department of the
            Treasury.
          </p>
        </LegalSection>

        <LegalSection title="Jurisdictional Availability">
          <p>
            Services are offered only in jurisdictions where VectorPay is authorized or otherwise
            permitted to conduct such activities. Availability of specific products and services may
            vary by jurisdiction. Questions may be directed to{" "}
            <a className="font-medium text-accent" href="mailto:compliance@vector-pay.com">
              compliance@vector-pay.com
            </a>
            .
          </p>
        </LegalSection>

        <LegalSection title="Pricing and Availability">
          <p>
            Published prices and fees describe our standard offering for standard risk merchants and
            are subject to change. Your actual pricing and limits are those stated in your signed
            merchant agreement. Approval is never guaranteed, and no statement on this website
            constitutes an offer of credit or a commitment to board any applicant.
          </p>
        </LegalSection>

        <LegalSection title="Forward-Looking Statements">
          <p>
            Statements about planned features, integrations, or timelines reflect current intent and
            are not commitments. We may change or discontinue any part of the services.
          </p>
        </LegalSection>

        <LegalSection title="Third Party Names and Links">
          <p>
            Third party names, including those of card networks, financial institutions, and
            technology providers, are used only to identify their services accurately and do not
            imply endorsement or partnership beyond what is stated. We are not responsible for the
            content or practices of any external website we link to.
          </p>
        </LegalSection>
      </LegalBody>
    </>
  );
}
