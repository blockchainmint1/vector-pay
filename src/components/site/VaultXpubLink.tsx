// Admin: link HME Vault's public (watch-only) keys so treasury addresses no longer need the SEED secret.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { previewVaultPairing, saveVaultPairing } from "@/lib/cashout/cashout.functions";

/** Reassembles HME Vault's animated multi-part QR (HMQR2:tag:n/total:chunk). */
class PartCollector {
  parts = new Map<number, string>();
  total = 0;
  tag = "";
  add(code: string): string | null {
    const m = /^HMQR2?:(?:([a-f0-9]{8}):)?(\d+)\/(\d+):([\s\S]*)$/.exec(code);
    if (!m) return code;
    const [, tag = "legacy", n, total, chunk] = m;
    if (this.total && (this.total !== Number(total) || this.tag !== tag)) {
      this.parts.clear();
    }
    this.total = Number(total);
    this.tag = tag;
    this.parts.set(Number(n), chunk ?? "");
    if (this.parts.size !== this.total) return null;
    return Array.from({ length: this.total }, (_, i) => this.parts.get(i + 1) ?? "").join("");
  }
}

type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };

export function Scanner({ onDone, onClose, hint }: { onDone: (t: string) => void; onClose: () => void; hint?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("Starting camera…");
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stop = false;
    const collector = new PartCollector();
    (async () => {
      const W = window as unknown as { BarcodeDetector?: new (o: object) => Detector };
      let detector: Detector | null = null;
      let jsQR: typeof import("jsqr").default | null = null;
      try {
        detector = W.BarcodeDetector ? new W.BarcodeDetector({ formats: ["qr_code"] }) : null;
      } catch {
        detector = null;
      }
      if (!detector) jsQR = (await import("jsqr")).default;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        setMsg(hint ? "Camera unavailable — type the words instead." : "Camera unavailable — paste the pairing text instead.");
        return;
      }
      const v = video.current;
      if (stop || !v) return;
      v.srcObject = stream;
      await v.play().catch(() => undefined);
      setMsg(hint ?? "Point the camera at the HME Vault watch-only QR.");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const tick = async () => {
        if (stop) return;
        if (v.readyState >= 2 && v.videoWidth) {
          let text: string | null = null;
          try {
            if (detector) text = (await detector.detect(v))[0]?.rawValue ?? null;
            else if (jsQR && ctx) {
              canvas.width = v.videoWidth;
              canvas.height = v.videoHeight;
              ctx.drawImage(v, 0, 0);
              text = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
            }
          } catch {
            /* frame error */
          }
          if (text) {
            const full = collector.add(text);
            if (full) return done.current(full);
            setMsg(`Reading… ${collector.parts.size} of ${collector.total} parts`);
          }
        }
        raf = requestAnimationFrame(() => void tick());
      };
      raf = requestAnimationFrame(() => void tick());
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="mt-3 rounded-md border border-border p-2">
      <video ref={video} muted playsInline className="aspect-square w-full max-w-xs rounded bg-muted object-cover" />
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{msg}</span>
        <button type="button" onClick={onClose} className="rounded-md border border-input px-2 py-1 text-foreground">
          Close camera
        </button>
      </div>
    </div>
  );
}

export function VaultXpubLink({ seedConfigured, linked }: { seedConfigured: boolean; linked: boolean }) {
  const preview = useServerFn(previewVaultPairing);
  const save = useServerFn(saveVaultPairing);
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [scan, setScan] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const p = useMutation({ mutationFn: (pairing: string) => preview({ data: { pairing, confirmReplace: false } }) });
  const s = useMutation({
    mutationFn: () => save({ data: { pairing: text, confirmReplace: confirm } }),
    onSuccess: () => {
      setText("");
      p.reset();
      void qc.invalidateQueries({ queryKey: ["deposit-addresses"] });
    },
  });
  const anyChanged = p.data?.changes.some((c) => c.changed) ?? false;

  return (
    <div className="mt-4 rounded-md border border-border p-3">
      <p className="font-medium text-foreground">{linked ? "Update keys from HME Vault" : "Link HME Vault (watch-only keys)"}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        In HME Vault open the treasury seed → "Show addresses &amp; watch-only QR". Scan it here or paste its text. Only public keys are
        stored — they can see deposits but can never move coins.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => setScan((v) => !v)} className="rounded-md border border-input px-2 py-1 text-xs text-foreground hover:border-accent">
          {scan ? "Hide camera" : "Scan from HME Vault"}
        </button>
      </div>
      {scan && (
        <Scanner
          onClose={() => setScan(false)}
          onDone={(t) => {
            setScan(false);
            setText(t);
            p.mutate(t);
          }}
        />
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder='{"hmvault":1,"fp":"…","txc":{…},"evm":{…},"tron":{…}}'
        className="mt-2 h-20 w-full rounded-md border border-input bg-background p-2 font-mono text-xs text-foreground"
      />
      <button
        type="button"
        disabled={!text.trim() || p.isPending}
        onClick={() => p.mutate(text)}
        className="mt-2 rounded-md border border-input px-2 py-1 text-xs text-foreground hover:border-accent disabled:opacity-50"
      >
        {p.isPending ? "Checking…" : "Check keys"}
      </button>
      {p.error && <p className="mt-2 text-xs text-destructive">{(p.error as Error).message}</p>}
      {p.data && (
        <div className="mt-3 text-xs">
          <p className="text-muted-foreground">Vault fingerprint {p.data.fingerprint ?? "—"}. These keys give:</p>
          <ul className="mt-1 space-y-1">
            {p.data.changes.map((c) => (
              <li key={c.chain} className="break-all">
                <span className="font-medium uppercase text-foreground">{c.chain}</span> {c.address}{" "}
                {c.current == null ? (
                  <span className="text-muted-foreground">(new)</span>
                ) : c.changed ? (
                  <span className="font-medium text-destructive">DIFFERENT from current {c.current}</span>
                ) : (
                  <span className="text-foreground">✓ matches current</span>
                )}
              </li>
            ))}
          </ul>
          {anyChanged && (
            <label className="mt-2 flex items-start gap-2 text-destructive">
              <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5" />
              I understand new deposits will go to the new addresses. Coins already in the old addresses stay there, and Beekeeper must be
              updated with the new list.
            </label>
          )}
          <button
            type="button"
            disabled={s.isPending || (anyChanged && !confirm)}
            onClick={() => s.mutate()}
            className="mt-2 rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-50"
          >
            {s.isPending ? "Saving…" : "Save vault keys"}
          </button>
          {s.error && <p className="mt-2 text-destructive">{(s.error as Error).message}</p>}
        </div>
      )}
      {s.data && <p className="mt-2 text-xs text-foreground">Saved {s.data.saved} vault keys.</p>}
      {linked && seedConfigured && (
        <p className="mt-2 text-xs text-destructive">
          The SEED secret is still stored on the site. Now that the vault is linked, delete it from the project's secrets.
        </p>
      )}
    </div>
  );
}
