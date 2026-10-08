import { createFileRoute } from "@tanstack/react-router";
import { HonestMoneySignIn } from "@/components/site/HonestMoneySignIn";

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
  return (
    <section className="bg-gradient-hero flex min-h-screen items-center justify-center px-4 py-24">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 shadow-strong">
        <h1 className="text-2xl font-bold text-foreground">Staff Sign In</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Internal operations console. Sign in with your Honest Money member account.
        </p>

        <div className="mt-6"><HonestMoneySignIn /></div>

        <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
          Only approved staff accounts can open the console. Unauthorized access is prohibited.
          Sessions are logged and monitored.
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          Customer? <a href="/account" className="underline">Sign in to your account</a>
        </p>
      </div>
    </section>
  );
}

