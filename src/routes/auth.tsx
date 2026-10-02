import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const title = "Staff Sign In — VectorPay LLC";
const description = "Authorized VectorPay staff sign in to the internal operations console.";


export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: otpError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: `${window.location.origin}/admin`,
      },
    });
    setBusy(false);
    if (otpError) {
      setError(otpError.message);
      return;
    }
    setSent(true);
  }

  return (
    <section className="bg-gradient-hero flex min-h-screen items-center justify-center px-4 py-24">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 shadow-strong">
        <h1 className="text-2xl font-bold text-foreground">Staff Sign In</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Internal operations console. We email a single-use sign-in link to authorized VectorPay
          personnel — no password required.
        </p>

        {sent ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-md border border-border bg-background p-4 text-sm text-foreground">
              <p className="font-medium">Check your inbox</p>
              <p className="mt-1 text-muted-foreground">
                A sign-in link was sent to <span className="text-foreground">{email}</span>. It
                expires shortly and can only be used once.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSent(false)}
              className="text-sm font-medium text-accent underline-offset-4 hover:underline"
            >
              Use a different email
            </button>
          </div>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={onSubmit}>
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Work email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40"
              />
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <button
              type="submit"
              disabled={busy}
              className="bg-gradient-primary inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {busy ? "Sending link…" : "Email me a sign-in link"}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
          Only pre-approved staff accounts can receive a link. Unauthorized access is prohibited.
          Sessions are logged and monitored.
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          Customer? <a href="/account" className="underline">Sign in to your account</a>
        </p>
      </div>
    </section>
  );
}

