import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, Lock, ShieldCheck, UserCog } from "lucide-react";

import { Card, IconTile, LegalBody, LegalSection, PageHeader } from "@/components/site/PageHeader";

const title = "Privacy Policy — VectorPay LLC";
const description =
  "How VectorPay LLC collects, uses, shares, and protects your personal information, plus your privacy rights and how to exercise them.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrivacyPage,
});

const glance = [
  { icon: Lock, title: "We protect your data", body: "Bank-grade security for all your information" },
  {
    icon: UserCog,
    title: "You're in control",
    body: "Access, update, or delete your data anytime",
  },
  {
    icon: ShieldCheck,
    title: "We don't sell your data",
    body: "Your information stays with us",
  },
  {
    icon: Eye,
    title: "Transparent practices",
    body: "We tell you exactly what we collect and why",
  },
];

function PrivacyPage() {
  return (
    <>
      <PageHeader
        badge="Your Privacy Matters"
        title="Privacy Policy"
        subtitle="We're committed to protecting your privacy and being transparent about how we use your data"
      />

      <LegalBody>
        <div>
          <h2 className="text-xl font-bold text-foreground">Privacy at a Glance</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Here's what you need to know about how we handle your information:
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {glance.map((item) => (
              <Card key={item.title}>
                <IconTile>
                  <item.icon className="h-6 w-6" />
                </IconTile>
                <h3 className="mt-4 text-base font-bold text-foreground">{item.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
              </Card>
            ))}
          </div>
        </div>

        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Last Updated: December 19, 2026
        </p>

        <p className="text-sm leading-relaxed text-muted-foreground">
          At VectorPay LLC, we take your privacy seriously. This Privacy Policy explains in simple
          terms how we collect, use, share, and protect your personal information when you use our
          services.
        </p>

        <Card>
          <h3 className="text-base font-bold text-foreground">Need all the legal details?</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            This page gives you the essentials. For our comprehensive Privacy Policy with full legal
            information required by US law, please visit:
          </p>
          <Link
            to="/privacy-policy"
            className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-gradient-primary px-5 text-sm font-semibold text-background"
          >
            View Full Privacy Policy
          </Link>
        </Card>

        <LegalSection title="What Information We Collect">
          <p className="font-semibold text-foreground">Information You Give Us</p>
          <p>When you apply for a merchant account or use our services, we collect:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Your name, email address, and phone number</li>
            <li>Business formation documents and beneficial ownership information</li>
            <li>Government ID and proof of address (required by law for financial services)</li>
            <li>Business bank account details and transaction history</li>
            <li>Information you provide when contacting support</li>
          </ul>
          <p className="font-semibold text-foreground">Information We Collect Automatically</p>
          <p>When you use our website and services:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Device information (like your browser type and operating system)</li>
            <li>How you interact with our website (pages visited, features used)</li>
            <li>Your IP address and general location</li>
            <li>
              Cookies and similar technologies (see our{" "}
              <Link to="/cookies" className="font-medium text-accent">
                Cookies Policy
              </Link>
              )
            </li>
          </ul>
          <p className="font-semibold text-foreground">Bank Account Information via Plaid</p>
          <p>
            When a payer connects a bank account, authentication happens with their own financial
            institution through Plaid. We never see or store online banking credentials. We receive
            only:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Verified account and routing numbers</li>
            <li>The account holder name, for ownership matching</li>
            <li>Account or balance status, to reduce returned payments</li>
          </ul>
        </LegalSection>

        <LegalSection title="Optional Address Suggestions">
          <p>In the in-wallet bank setup form, street text you type is sent to Google Maps to suggest US mailing addresses. We do not include your name, email, bank details or wallet information in those requests. You can enter or correct every address field manually. Please check the selected address before continuing.</p>
          <p>Google's processing is governed by its <a href="https://policies.google.com/privacy" className="font-medium text-accent">Privacy Policy</a>. Suggestions are subject to the <a href="https://maps.google.com/help/terms_maps/" className="font-medium text-accent">Google Maps/Google Earth Additional Terms of Service</a>.</p>
        </LegalSection>

        <LegalSection title="How We Use Your Information">
          <p>We use your information to:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <span className="font-semibold text-foreground">Provide Our Services</span> — process
              payments, manage your account, and deliver the services you request
            </li>
            <li>
              <span className="font-semibold text-foreground">Keep Things Secure</span> — prevent
              fraud, detect suspicious activity, and protect your account
            </li>
            <li>
              <span className="font-semibold text-foreground">Follow the Law</span> — meet legal
              requirements for financial services, including anti-money laundering checks
            </li>
            <li>
              <span className="font-semibold text-foreground">Improve Our Services</span> —
              understand how you use our platform and make it better
            </li>
            <li>
              <span className="font-semibold text-foreground">Communicate With You</span> — send
              important updates, respond to inquiries, and provide customer support
            </li>
            <li>
              <span className="font-semibold text-foreground">Underwrite and Monitor</span> — assess
              merchant applications and monitor accounts against approved limits
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="When We Share Your Information">
          <p>We don't sell your personal information. We only share it when:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <span className="font-semibold text-foreground">You ask us to</span> — when you
              authorize a payment or connect a bank account
            </li>
            <li>
              <span className="font-semibold text-foreground">With service providers</span> —
              companies that help us run our services, including processors and security providers
            </li>
            <li>
              <span className="font-semibold text-foreground">To comply with the law</span> — when
              required by legal obligations, court orders, or regulatory requirements
            </li>
            <li>
              <span className="font-semibold text-foreground">To protect rights and safety</span> —
              when necessary to prevent fraud or protect our users and services
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Your Privacy Rights">
          <p>You have control over your personal information. Here's what you can do:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <span className="font-semibold text-foreground">Access Your Data</span> — request a
              copy of the personal information we have about you
            </li>
            <li>
              <span className="font-semibold text-foreground">Correct Your Data</span> — update
              inaccurate or incomplete information
            </li>
            <li>
              <span className="font-semibold text-foreground">Delete Your Data</span> — request
              deletion of your personal information (subject to legal requirements)
            </li>
            <li>
              <span className="font-semibold text-foreground">Export Your Data</span> — get your
              data in a portable format (data portability)
            </li>
            <li>
              <span className="font-semibold text-foreground">Opt Out of Marketing</span> —
              unsubscribe from promotional emails at any time
            </li>
            <li>
              <span className="font-semibold text-foreground">Object to Processing</span> — object
              to certain uses of your data (where legally permitted)
            </li>
          </ul>
          <p className="font-semibold text-foreground">How to exercise your rights:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Log into your merchant portal to manage most settings</li>
            <li>
              Email us at{" "}
              <a className="font-medium text-accent" href="mailto:privacy@vector-pay.com">
                privacy@vector-pay.com
              </a>
            </li>
            <li>Write to us at the address below</li>
          </ul>
          <p>
            We'll respond to your request within 30 days (or as required by law in your
            jurisdiction).
          </p>
        </LegalSection>

        <LegalSection title="How We Protect Your Information">
          <p>We use industry-leading security measures to protect your data:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <span className="font-semibold text-foreground">Encryption</span> — your data is
              encrypted in transit and at rest
            </li>
            <li>
              <span className="font-semibold text-foreground">Terminal-Level Protection</span> —
              card data is encrypted in the terminal and never touches your systems
            </li>
            <li>
              <span className="font-semibold text-foreground">Access Controls</span> — limited
              access to authorized personnel only
            </li>
            <li>
              <span className="font-semibold text-foreground">Regular Audits</span> — we regularly
              test and update our security
            </li>
          </ul>
        </LegalSection>

        <LegalSection title="Where We Operate">
          <p>
            VectorPay serves businesses domiciled in the United States and complies with applicable
            U.S. federal and state privacy law, including the California Consumer Privacy Act as
            amended by the CPRA.
          </p>
          <p>
            For complete details about your rights based on your state of residence, please see our{" "}
            <Link to="/privacy-policy" className="font-medium text-accent">
              Full Privacy Policy
            </Link>
            .
          </p>
        </LegalSection>

        <LegalSection title="How Long We Keep Your Data">
          <p>We keep your information only as long as necessary to:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Provide our services to you</li>
            <li>
              Comply with legal obligations (financial services require us to keep records for
              specific periods, generally at least five years)
            </li>
            <li>Resolve disputes and enforce our agreements</li>
            <li>Prevent fraud and maintain security</li>
          </ul>
          <p>When we no longer need your information, we securely delete or anonymize it.</p>
        </LegalSection>

        <LegalSection title="Children's Privacy">
          <p>
            Our services are not intended for anyone under 18. We don't knowingly collect
            information from children. If you're a parent and believe your child has provided us
            with information, please contact us immediately.
          </p>
        </LegalSection>

        <LegalSection title="Changes to This Policy">
          <p>We may update this Privacy Policy from time to time. When we do, we'll:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Update the "Last Updated" date at the top</li>
            <li>Notify you by email or through our website for significant changes</li>
            <li>Give you time to review changes before they take effect</li>
          </ul>
        </LegalSection>

        <LegalSection title="Questions or Concerns?">
          <p>
            We're here to help. If you have questions about your privacy or this policy, reach out
            to us:
          </p>
          <p>
            VectorPay LLC
            <br />
            Email:{" "}
            <a className="font-medium text-accent" href="mailto:privacy@vector-pay.com">
              privacy@vector-pay.com
            </a>
            <br />
            Compliance:{" "}
            <a className="font-medium text-accent" href="mailto:compliance@vector-pay.com">
              compliance@vector-pay.com
            </a>
            <br />
            Address: 1001 S Main St # 11903, Kalispell, MT 59901, United States
            <br />
            Montana filing number: C1581254
          </p>
        </LegalSection>

        <Card>
          <h3 className="text-base font-bold text-foreground">Need More Details?</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            This page covers the essentials, but if you want the complete legal version with all
            regulatory details and comprehensive rights descriptions:
          </p>
          <Link
            to="/privacy-policy"
            className="mt-4 inline-flex h-10 items-center justify-center rounded-md bg-gradient-primary px-5 text-sm font-semibold text-background"
          >
            Read Full Privacy Policy
          </Link>
          <p className="mt-4 text-sm text-muted-foreground">
            Also see:{" "}
            <Link to="/terms" className="font-medium text-accent">
              Terms of Use
            </Link>{" "}
            •{" "}
            <Link to="/cookies" className="font-medium text-accent">
              Cookies Policy
            </Link>
          </p>
        </Card>
      </LegalBody>
    </>
  );
}
