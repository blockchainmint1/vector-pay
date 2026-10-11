import { supabase } from "@/integrations/supabase/client";

const FORCE_LOGIN_KEY = "hm_force_login";

export function honestMoneyLoginUrl() {
  const back = `${window.location.origin}/sso`;
  let force = false;
  try { force = localStorage.getItem(FORCE_LOGIN_KEY) === "1"; } catch { /* ignore */ }
  return `https://honest.money/sso-login?popup=1${force ? "&prompt=login" : ""}&return_to=${encodeURIComponent(back)}`;
}

/** Ends our session, then the honest.money session, per the HME sign-out rules. */
export async function signOutEverywhere(returnPath = "/") {
  await supabase.auth.signOut();
  try { localStorage.setItem(FORCE_LOGIN_KEY, "1"); } catch { /* ignore */ }
  const back = `${window.location.origin}${returnPath}`;
  window.location.assign(`https://honest.money/logout?return_to=${encodeURIComponent(back)}`);
}

export function clearForceLogin() {
  try { localStorage.removeItem(FORCE_LOGIN_KEY); } catch { /* ignore */ }
}

function openLogin() {
  const url = honestMoneyLoginUrl();
  const w = 480, h = 680;
  const left = window.screenX + (window.outerWidth - w) / 2;
  const top = window.screenY + (window.outerHeight - h) / 2;
  const popup = window.open(url, "hm_sso", `width=${w},height=${h},left=${left},top=${top}`);
  if (!popup) window.location.assign(url); // popup blocked → full-page fallback
}

export function HonestMoneySignIn({ label = "Sign in with Honest Money" }: { label?: string }) {
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={openLogin}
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
