export function honestMoneyLoginUrl() {
  const back = `${window.location.origin}/sso`;
  return `https://honest.money/sso-login?return_to=${encodeURIComponent(back)}`;
}

export function HonestMoneySignIn({ label = "Sign in with Honest Money" }: { label?: string }) {
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => window.location.assign(honestMoneyLoginUrl())}
        className="bg-gradient-primary inline-flex h-11 w-full items-center justify-center rounded-md text-sm font-semibold text-background shadow-soft transition-opacity hover:opacity-90"
      >
        {label}
      </button>
      <p className="text-xs text-muted-foreground">
        Not a member yet?{" "}
        <a href="https://honest.money/join" className="font-medium text-accent underline">Join Honest Money</a>, then come back and sign in.
      </p>
    </div>
  );
}
