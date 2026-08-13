import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Card, LegalBody, PageHeader } from "@/components/site/PageHeader";

const title = "Cookie Settings — VectorPay LLC";
const description =
  "Choose which optional cookies VectorPay may set in this browser. Your choices are stored for twelve months.";

export const Route = createFileRoute("/cookie-settings")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
    ],
  }),
  component: CookieSettingsPage,
});

const STORAGE_KEY = "vectorpay_cookie_prefs";

function CookieSettingsPage() {
  const [prefs, setPrefs] = useState(true);
  const [analytics, setAnalytics] = useState(false);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { preferences?: boolean; analytics?: boolean };
      setPrefs(parsed.preferences !== false);
      setAnalytics(parsed.analytics === true);
    } catch {
      /* ignore unreadable storage */
    }
  }, []);

  function persist(nextPrefs: boolean, nextAnalytics: boolean, message: string) {
    setPrefs(nextPrefs);
    setAnalytics(nextAnalytics);
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          preferences: nextPrefs,
          analytics: nextAnalytics,
          savedAt: new Date().toISOString(),
        }),
      );
      setSaved(message);
    } catch {
      setSaved("We couldn't store your choices in this browser.");
    }
  }

  return (
    <>
      <PageHeader
        title="Cookie Settings"
        subtitle="Your choices are stored in this browser for twelve months"
      />

      <LegalBody>
        <Card>
          <h2 className="text-base font-bold text-foreground">Strictly Necessary</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Authentication, session integrity, and fraud prevention on the merchant portal.
          </p>
          <p className="mt-3 text-sm font-semibold text-foreground">Always on</p>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-foreground">Preferences</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Remembers these cookie choices and your interface settings between visits.
          </p>
          <button
            type="button"
            onClick={() => persist(!prefs, analytics, "Your choices have been saved.")}
            className="mt-3 inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-semibold text-foreground hover:bg-accent/10"
          >
            {prefs ? "On — turn off" : "Off — turn on"}
          </button>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-foreground">Analytics</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Aggregate traffic measurement. No advertising, no cross-site tracking, no sale of data.
          </p>
          <button
            type="button"
            onClick={() => persist(prefs, !analytics, "Your choices have been saved.")}
            className="mt-3 inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-semibold text-foreground hover:bg-accent/10"
          >
            {analytics ? "On — turn off" : "Off — turn on"}
          </button>
        </Card>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => persist(prefs, analytics, "Your choices have been saved.")}
            className="bg-gradient-primary inline-flex h-10 items-center justify-center rounded-md px-5 text-sm font-semibold text-background"
          >
            Save Choices
          </button>
          <button
            type="button"
            onClick={() => persist(false, false, "Optional cookies have been rejected.")}
            className="inline-flex h-10 items-center justify-center rounded-md border border-input bg-background px-5 text-sm font-semibold text-foreground hover:bg-accent/10"
          >
            Reject Optional
          </button>
        </div>

        {saved ? (
          <p aria-live="polite" className="text-sm font-medium text-accent">
            {saved}
          </p>
        ) : null}
      </LegalBody>
    </>
  );
}
