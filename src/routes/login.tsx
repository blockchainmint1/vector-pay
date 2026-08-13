import { createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";

const title = "Merchant Portal Access — VectorPay LLC";
const description =
  "Sign in to the VectorPay merchant portal for batches, deposits, disputes, statements, terminal status, and user permissions.";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});

const features = [
  "Daily batch and settlement detail",
  "Dispute notices and evidence upload",
  "Monthly statements and fee breakdown",
  "User management and role permissions",
];

function LoginPage() {
  return (
    <section className="bg-gradient-hero relative flex min-h-screen items-center overflow-hidden pt-24 pb-16">
      <div className="absolute top-24 right-10 h-80 w-80 rounded-full bg-gold/10 blur-3xl" />
      <div className="relative z-10 container mx-auto grid gap-12 px-4 lg:grid-cols-2 lg:items-center">
        <div className="text-background">
          <h1 className="text-4xl font-bold md:text-5xl">Portal Access</h1>
          <p className="mt-4 text-lg text-background/90">
            Access is limited to approved merchants and authorized users named on the account.
            Batches, deposits, disputes, statements, and terminal status all live here.
          </p>
          <ul className="mt-8 space-y-3">
            {features.map((item) => (
              <li key={item} className="flex gap-3 text-sm text-background/90">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-border bg-card p-8 shadow-strong">
          <h2 className="text-2xl font-bold text-foreground">Merchant Sign In</h2>
          <form
            className="mt-6 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <div>
              <label
                htmlFor="portal-email"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Email
              </label>
              <input
                id="portal-email"
                name="email"
                type="email"
                autoComplete="email"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40"
              />
            </div>
            <div>
              <label
                htmlFor="portal-password"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Password
              </label>
              <input
                id="portal-password"
                name="password"
                type="password"
                autoComplete="current-password"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40"
              />
            </div>
            <button
              type="submit"
              className="bg-gradient-primary inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background shadow-soft transition-opacity hover:opacity-90"
            >
              Sign In
            </button>
          </form>
          <a
            href="mailto:support@vector-pay.com"
            className="mt-4 block text-center text-sm font-medium text-accent"
          >
            Forgot your password?
          </a>
          <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
            Unauthorized access to this system is prohibited. Sessions are logged, and access
            attempts are monitored and retained.
          </p>
        </div>
      </div>
    </section>
  );
}
