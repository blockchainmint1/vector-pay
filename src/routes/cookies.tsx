import { createFileRoute, Link } from "@tanstack/react-router";

import { Card, LegalBody, LegalSection, PageHeader } from "@/components/site/PageHeader";

const title = "Cookies Policy — VectorPay LLC";
const description =
  "How VectorPay uses a deliberately small set of cookies: strictly necessary, preferences, and optional analytics. No advertising or cross-site tracking.";

export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: CookiesPage,
});

const rows: Array<[string, string, string]> = [
  [
    "Strictly necessary",
    "Session",
    "Portal authentication, session integrity, and cross-site request forgery protection. Cannot be disabled.",
  ],
  ["Preferences", "12 months", "Remembers your cookie choices and interface settings."],
  ["Analytics", "13 months", "Aggregate page and traffic measurement. Optional."],
];

function CookiesPage() {
  return (
    <>
      <PageHeader title="Cookies Policy" subtitle="How we use cookies and what you can turn off" />

      <LegalBody>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Last Updated: August 12, 2026
        </p>

        <LegalSection title="What Cookies We Set">
          <p>
            A cookie is a small file stored by your browser. We use a deliberately small set,
            described below. We do not use advertising, retargeting, or cross-site tracking cookies,
            and we do not permit third party advertising networks on this site.
          </p>
        </LegalSection>

        <Card className="overflow-hidden p-0">
          <table className="w-full text-sm">
            <thead className="bg-secondary">
              <tr>
                <th className="px-5 py-3 text-left font-semibold text-foreground">Category</th>
                <th className="px-5 py-3 text-left font-semibold text-foreground">Retention</th>
                <th className="px-5 py-3 text-left font-semibold text-foreground">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(([category, retention, purpose]) => (
                <tr key={category}>
                  <td className="px-5 py-3 font-medium text-foreground">{category}</td>
                  <td className="px-5 py-3 text-muted-foreground">{retention}</td>
                  <td className="px-5 py-3 text-muted-foreground">{purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <LegalSection title="Managing Cookies">
          <p>
            You can change your choice at any time on our cookie settings page, or block and delete
            cookies in your browser settings. Blocking strictly necessary cookies will prevent the
            merchant portal from functioning.
          </p>
          <Link
            to="/cookie-settings"
            className="bg-gradient-primary mt-2 inline-flex h-10 items-center justify-center rounded-md px-5 text-sm font-semibold text-background"
          >
            Open Cookie Settings
          </Link>
        </LegalSection>
      </LegalBody>
    </>
  );
}
