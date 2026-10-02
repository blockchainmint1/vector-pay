import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Card } from "@/components/site/PageHeader";

const title = "Your VectorPay Account — Sign Up or Sign In";
const description =
  "Create a VectorPay account, link your payout bank once, and connect your wallet for one-tap cash-outs and buys.";

export const Route = createFileRoute("/account")({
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
  component: AccountEntry,
});

function AccountEntry() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/dashboard` },
    });
    setBusy(false);
    if (err) setError(err.message);
    else setSent(true);
  }

  return (
    <>
      <PageHeader
        badge="Customer accounts"
        title="One account. Every wallet."
        subtitle="Set up once: tell us who you are, link your payout bank, and connect your wallet. After that, cash-outs are one tap."
      />
      <section className="bg-background py-16">
        <div className="container mx-auto grid max-w-4xl gap-8 px-4 md:grid-cols-2">
          <Card>
            {signedIn ? (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-foreground">You're signed in</h2>
                <button
                  onClick={() => navigate({ to: "/dashboard" })}
                  className="bg-gradient-primary inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background"
                >
                  Go to my dashboard
                </button>
              </div>
            ) : sent ? (
              <div className="space-y-3">
                <h2 className="text-xl font-bold text-foreground">Check your inbox</h2>
                <p className="text-sm text-muted-foreground">
                  We sent a sign-in link to <span className="text-foreground">{email}</span>. Open it on this device to continue.
                </p>
                <button onClick={() => setSent(false)} className="text-sm font-medium text-accent hover:underline">
                  Use a different email
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <h2 className="text-xl font-bold text-foreground">Create an account or sign in</h2>
                <p className="text-sm text-muted-foreground">No password. We email you a single-use link.</p>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40"
                />
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <button
                  disabled={busy}
                  className="bg-gradient-primary inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background disabled:opacity-60"
                >
                  {busy ? "Sending…" : "Email me a sign-in link"}
                </button>
              </form>
            )}
          </Card>
          <div className="space-y-4">
            {[
              ["1", "Tell us about you", "Name and mailing address, asked only once."],
              ["2", "Link your payout bank", "Securely through Plaid. We never show your full numbers."],
              ["3", "Connect your wallet", "Scan a QR code with Beekeeper. That's it."],
            ].map(([n, h, p]) => (
              <div key={n} className="flex gap-4">
                <div className="bg-gradient-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-background">{n}</div>
                <div>
                  <p className="font-semibold text-foreground">{h}</p>
                  <p className="text-sm text-muted-foreground">{p}</p>
                </div>
              </div>
            ))}
            <p className="pt-2 text-xs text-muted-foreground">
              VectorPay staff? <Link to="/auth" className="underline">Staff sign in</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
