// Bank setup shown inside a wallet (BeeKeeper frames this one page).
// No sign-in and no cookies: the one-time session token comes in the address,
// and the proof that opens the bank step is kept by this browser only.
// This page never listens to messages from the page that frames it.
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ExternalLink, Landmark, Loader2, Lock, MailCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { openPlaidLink } from "@/lib/plaid/plaid-link";
import { EMBED_PARENT_ORIGIN } from "@/lib/embed/setup-rules";
import {
  confirmSetupCodeFn,
  finishSetupBankFn,
  getSetupState,
  sendSetupCodeFn,
  startSetupBankFn,
} from "@/lib/embed/setup.functions";
import type { SetupState } from "@/lib/embed/setup.server";
import { SetupAddressInput } from "@/components/site/SetupAddressInput";

type Search = { session?: string; bank?: string; oauth_state_id?: string };
const str = (v: unknown) => (typeof v === "string" && v ? v : typeof v === "number" ? String(v) : undefined);

export const Route = createFileRoute("/embed/setup")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const session = str(s["session"]);
    const bank = str(s["bank"]);
    const oauth = str(s["oauth_state_id"]);
    return { ...(session ? { session } : {}), ...(bank ? { bank } : {}), ...(oauth ? { oauth_state_id: oauth } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Set up your bank payout — VectorPay" },
      { name: "description", content: "Tell VectorPay who you are and connect the bank account your cash-outs are paid to." },
      { property: "og:title", content: "Set up your bank payout — VectorPay" },
      { property: "og:description", content: "Connect the bank account your cash-outs are paid to." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: EmbedSetup,
});

const btn =
  "bg-gradient-primary inline-flex h-12 w-full items-center justify-center gap-2 rounded-md px-4 text-base font-semibold text-background disabled:opacity-60";
const input =
  "w-full rounded-md border border-input bg-background px-3 py-2.5 text-base text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring/40";
const linkBtn = "text-sm text-primary underline disabled:opacity-60";

const STORE = "vp-embed-setup";
type Stored = { session: string; proof?: string; linkToken?: string };

function readStore(): Stored | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(STORE) ?? "null") as Stored | null;
    return v && typeof v.session === "string" ? v : null;
  } catch {
    return null;
  }
}
function writeStore(v: Stored) {
  try {
    window.sessionStorage.setItem(STORE, JSON.stringify(v));
  } catch {
    /* storage can be blocked inside a frame; the proof then lives in memory only */
  }
}

/** Tell the wallet that frames us to re-check with VectorPay's server. Never carries personal data. */
function nudgeParent(msg: { status: "done" } | { status: "height"; height: number }) {
  if (window.parent === window) return;
  window.parent.postMessage({ type: "vectorpay-setup", ...msg }, EMBED_PARENT_ORIGIN);
}

type Screen = "loading" | "expired" | "details" | "known" | "code" | "bank" | "done";

function EmbedSetup() {
  const search = Route.useSearch();
  const fetchState = useServerFn(getSetupState);
  const sendCode = useServerFn(sendSetupCodeFn);
  const confirmCode = useServerFn(confirmSetupCodeFn);
  const startBank = useServerFn(startSetupBankFn);
  const finishBank = useServerFn(finishSetupBankFn);

  const [screen, setScreen] = useState<Screen>("loading");
  const [session, setSession] = useState<string | null>(null);
  const proofRef = useRef<string | undefined>(undefined);
  const [framed, setFramed] = useState(false);
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [known, setKnown] = useState(false);
  const [bank, setBank] = useState<SetupState["bank"]>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [popupUrl, setPopupUrl] = useState<string | null>(null);
  const [f, setF] = useState({ fullName: "", email: "", addressLine1: "", addressLine2: "", city: "", state: "", postalCode: "" });
  const root = useRef<HTMLDivElement>(null);
  const resumed = useRef(false);

  const apply = useCallback((s: SetupState) => {
    setKnown(s.known);
    if (s.emailHint) setEmailHint(s.emailHint);
    if (s.bank) setBank(s.bank);
    if (s.step === "expired") setScreen("expired");
    else if (s.step === "done") setScreen("done");
    else if (s.step === "bank") setScreen("bank");
    else setScreen((cur) => (cur === "code" ? cur : s.known ? "known" : "details"));
  }, []);

  const runPlaid = useCallback(
    async (token: string, linkToken: string, received?: string) => {
      const proof = proofRef.current;
      if (!proof) throw new Error("Please confirm your email again.");
      const out = await openPlaidLink(linkToken, received);
      const r = await finishBank({ data: { session: token, proof, ...out } });
      if (!r.ok) throw new Error(r.error);
      writeStore({ session: token, proof });
      apply(r.state);
    },
    [finishBank, apply],
  );

  // First load: pick up the token (and, in the bank window, the proof) and ask where we are.
  useEffect(() => {
    const stored = readStore();
    const token = search.session ?? stored?.session ?? null;
    const fromHash = /^#p=([A-Za-z0-9_-]{20,200})$/.exec(window.location.hash)?.[1];
    if (fromHash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const proof = fromHash ?? (stored && stored.session === token ? stored.proof : undefined);
    proofRef.current = proof;
    setFramed(window.parent !== window);
    setSession(token);
    if (!token) {
      setScreen("expired");
      return;
    }
    writeStore({ session: token, ...(proof ? { proof } : {}), ...(stored?.session === token && stored.linkToken ? { linkToken: stored.linkToken } : {}) });
    let alive = true;
    (async () => {
      try {
        const s = await fetchState({ data: { session: token, ...(proof ? { proof } : {}) } });
        if (!alive) return;
        apply(s);
        // Back from a bank that signs in on its own site: finish the connection.
        if (s.step === "bank" && search.oauth_state_id && stored?.linkToken && stored.session === token && !resumed.current) {
          resumed.current = true;
          setBusy(true);
          try {
            await runPlaid(token, stored.linkToken, window.location.href);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Bank connection failed.");
          } finally {
            setBusy(false);
          }
        }
      } catch {
        if (alive) setError("Couldn't load the setup. Check your connection and reload.");
      }
    })();
    return () => {
      alive = false;
    };
    // Runs once per page load on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the wallet's frame the right height.
  useEffect(() => {
    const el = root.current;
    if (!el || window.parent === window) return;
    const send = () => nudgeParent({ status: "height", height: Math.ceil(el.scrollHeight) + 8 });
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [screen]);

  useEffect(() => {
    if (screen === "done") nudgeParent({ status: "done" });
  }, [screen]);

  // Framed bank step: the bank opens in its own window, so keep asking whether it finished.
  useEffect(() => {
    if (screen !== "bank" || !framed || !session) return;
    const timer = window.setInterval(async () => {
      try {
        const proof = proofRef.current;
        const s = await fetchState({ data: { session, ...(proof ? { proof } : {}) } });
        if (s.step === "done" || s.step === "expired") apply(s);
      } catch {
        /* try again on the next tick */
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [screen, framed, session, fetchState, apply]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const onSend = (withProfile: boolean) =>
    act(async () => {
      if (!session) return;
      const { addressLine2, ...rest } = f;
      const r = await sendCode({
        data: { session, ...(withProfile ? { profile: { ...rest, ...(addressLine2.trim() ? { addressLine2 } : {}) } } : {}) },
      });
      if (!r.ok) throw new Error(r.error);
      setEmailHint(r.emailHint);
      setCode("");
      setScreen("code");
    });

  const onConfirm = () =>
    act(async () => {
      if (!session) return;
      const r = await confirmCode({ data: { session, code: code.trim() } });
      if (!r.ok) throw new Error(r.error);
      proofRef.current = r.proof;
      writeStore({ session, proof: r.proof });
      setScreen("bank");
      apply(r.state);
    });

  const onBank = () =>
    act(async () => {
      if (!session || !proofRef.current) throw new Error("Please confirm your email again.");
      if (framed) {
        // Banks that sign in on their own site can't do it inside a frame, so the
        // bank step always runs in its own window and reports back to the session.
        const url = `/embed/setup?session=${encodeURIComponent(session)}&bank=1#p=${proofRef.current}`;
        setPopupUrl(url);
        window.open(url, "_blank");
        return;
      }
      const https = window.location.protocol === "https:";
      const r = await startBank({ data: { session, proof: proofRef.current, redirect: https } });
      if (!r.ok) throw new Error(r.error);
      writeStore({ session, proof: proofRef.current, linkToken: r.linkToken });
      await runPlaid(session, r.linkToken);
    });

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const inBankWindow = !framed && search.bank === "1";

  return (
    <div ref={root} className="mx-auto w-full max-w-[480px] bg-background px-4 py-5 text-foreground">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-lg font-bold text-foreground">VectorPay</p>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Lock className="h-3 w-3" /> Secure bank setup
        </p>
      </div>

      {screen === "loading" && (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {error ?? "Loading…"}
        </p>
      )}

      {screen === "expired" && (
        <div className="space-y-2 py-6">
          <h1 className="text-xl font-bold">This setup link has expired</h1>
          <p className="text-sm text-muted-foreground">
            Go back to your wallet and tap <span className="font-medium text-foreground">Set up my bank</span> again. Anything you already finished is saved.
          </p>
        </div>
      )}

      {screen === "details" && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void onSend(true);
          }}
        >
          <h1 className="text-xl font-bold">Step 1 of 3 · Your details</h1>
          <p className="text-sm text-muted-foreground">
            VectorPay pays your bank, so we need your legal name and mailing address. Asked only once.
          </p>
          <input className={input} placeholder="Full legal name" autoComplete="name" required minLength={2} value={f.fullName} onChange={set("fullName")} />
          <input className={input} type="email" placeholder="Email" autoComplete="email" required value={f.email} onChange={set("email")} />
          <SetupAddressInput session={session} value={f.addressLine1}
            onChange={(addressLine1) => setF((prev) => ({ ...prev, addressLine1 }))}
            onSelect={(address) => setF((prev) => ({ ...prev, ...address }))} />
          <input className={input} placeholder="Apt, suite (optional)" autoComplete="address-line2" value={f.addressLine2} onChange={set("addressLine2")} />
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.3fr)] gap-2">
            <input className={input} placeholder="City" autoComplete="address-level2" required minLength={2} value={f.city} onChange={set("city")} />
            <input className={input} placeholder="State" autoComplete="address-level1" required minLength={2} maxLength={2} value={f.state} onChange={set("state")} />
            <input className={input} placeholder="ZIP" autoComplete="postal-code" inputMode="numeric" required minLength={3} value={f.postalCode} onChange={set("postalCode")} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button className={btn} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Email me a code
          </button>
          <p className="text-xs text-muted-foreground">
            Already have a VectorPay account? Use the same email and we&apos;ll connect this wallet to it.
          </p>
        </form>
      )}

      {screen === "known" && (
        <div className="space-y-3">
          <h1 className="text-xl font-bold">Welcome back</h1>
          <p className="text-sm text-muted-foreground">
            This wallet already has a VectorPay account. To continue, we&apos;ll email a 6-digit code to{" "}
            <span className="font-medium text-foreground">{emailHint ?? "the email on your account"}</span>.
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button className={btn} disabled={busy} onClick={() => void onSend(false)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />} Email me a code
          </button>
        </div>
      )}

      {screen === "code" && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void onConfirm();
          }}
        >
          <h1 className="text-xl font-bold">Step 2 of 3 · Check your email</h1>
          <p className="text-sm text-muted-foreground">
            We sent a 6-digit code to <span className="font-medium text-foreground">{emailHint}</span>. It expires in 10 minutes.
          </p>
          <input
            className={`${input} text-center text-2xl tracking-[0.4em]`}
            aria-label="6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button className={btn} disabled={busy || code.length !== 6}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Confirm
          </button>
          <div className="flex justify-between">
            <button type="button" className={linkBtn} disabled={busy} onClick={() => void onSend(!known)}>
              Send a new code
            </button>
            {!known && (
              <button type="button" className={linkBtn} disabled={busy} onClick={() => { setError(null); setScreen("details"); }}>
                Change my details
              </button>
            )}
          </div>
        </form>
      )}

      {screen === "bank" && (
        <div className="space-y-3">
          <h1 className="text-xl font-bold">Step 3 of 3 · Connect your bank</h1>
          <p className="text-sm text-muted-foreground">
            Pick the checking or savings account your cash-outs are paid to. You sign in with your bank through Plaid; VectorPay
            stores the account encrypted and only ever shows the last 4 digits.
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <button className={btn} disabled={busy} onClick={() => void onBank()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />} Connect my bank
            {framed ? <ExternalLink className="h-4 w-4" /> : null}
          </button>
          {framed && !popupUrl && (
            <p className="text-xs text-muted-foreground">Your bank opens in its own window. Come back here when you&apos;re done.</p>
          )}
          {framed && popupUrl && (
            <div className="space-y-2 rounded-md border border-border p-3 text-sm text-muted-foreground">
              <p className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Waiting for your bank… this moves on by itself.
              </p>
              <a href={popupUrl} target="_blank" rel="noreferrer" className={linkBtn}>
                Window didn&apos;t open? Tap here
              </a>
            </div>
          )}
        </div>
      )}

      {screen === "done" && (
        <div className="space-y-3 py-6 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
          <h1 className="text-xl font-bold">{bank ? "Bank connected" : "You're all set"}</h1>
          <p className="text-sm text-muted-foreground">
            {bank
              ? `Cash-outs will be paid to ${bank.institution ?? "your bank"} ····${bank.mask}.`
              : "Your payout bank is on file with VectorPay."}{" "}
            {inBankWindow ? "You can close this window and go back to your wallet." : framed ? "Your wallet is getting ready…" : "Go back to your wallet to cash out."}
          </p>
          {inBankWindow && (
            <button className={btn} onClick={() => window.close()}>
              Close this window
            </button>
          )}
        </div>
      )}

      <p className="mt-6 text-center text-[11px] leading-relaxed text-muted-foreground">
        VectorPay LLC is a FinCEN-registered Money Services Business. Your wallet never sees your name, email or bank sign-in.
      </p>
    </div>
  );
}
