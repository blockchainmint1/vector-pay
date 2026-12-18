// Public VectorPay pages may not be framed. The one exception is BeeKeeper's
// bank-setup page. Editor previews need their own framing allow-list or the
// Lovable editor could not display the app; a preview-looking public hostname
// never qualifies.
import { EMBED_PARENT_ORIGIN, EMBED_PATH } from "@/lib/embed/setup-rules";

const EDITOR_ANCESTORS = [
  "https://lovable.dev",
  "https://*.lovable.dev",
  "https://gptengineer.app",
  "https://*.gptengineer.app",
  "http://localhost:3000",
].join(" ");

const PREVIEW_SUFFIXES = ["lovable.app", "gpt-eng.com", "gptengineer.run", "lovableproject.com", "lovableproject-dev.com"];

function hasSuffix(hostname: string, suffix: string) {
  return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

/** Recognise actual Lovable preview surfaces, not arbitrary lookalike names. */
export function isEditorPreviewHost(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase();
  if (hostname === "localhost" || hostname === "127.0.0.1") return true;
  if (!PREVIEW_SUFFIXES.some((suffix) => hasSuffix(hostname, suffix))) return false;

  const first = hostname.split(".")[0] ?? "";
  if (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(first)) return true;
  if (/^project--[0-9a-f-]{36}-dev$/.test(first)) return true;

  // Branded live previews have exactly one workspace label between the live
  // label and the recognised hosting suffix.
  if (!/^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/.test(first)) return false;
  const suffix = PREVIEW_SUFFIXES.find((candidate) => hasSuffix(hostname, candidate));
  if (!suffix) return false;
  const middle = hostname.slice(first.length + 1, -(suffix.length + 1));
  return /^[a-z0-9-]+$/.test(middle);
}

export function frameAncestorsFor(hostname: string, pathname: string): string {
  const preview = isEditorPreviewHost(hostname);
  if (pathname === EMBED_PATH) {
    return preview ? `${EMBED_PARENT_ORIGIN} ${EDITOR_ANCESTORS}` : EMBED_PARENT_ORIGIN;
  }
  return preview ? EDITOR_ANCESTORS : "'none'";
}

/** Keeps every other rule a response already carries and swaps in ours for framing. */
export function mergeFrameAncestors(existing: string | null, ancestors: string): string {
  const kept = (existing ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "" && !/^frame-ancestors(\s|$)/i.test(part));
  return [...kept, `frame-ancestors ${ancestors}`].join("; ");
}

/** Writes the framing rules onto a response's headers. Throws if the headers are locked. */
export function applyFrameHeaders(headers: Headers, hostname: string, pathname: string): void {
  const ancestors = frameAncestorsFor(hostname, pathname);
  headers.set("content-security-policy", mergeFrameAncestors(headers.get("content-security-policy"), ancestors));
  headers.delete("x-frame-options");
  if (ancestors === "'none'") headers.set("x-frame-options", "DENY");
  // The setup address carries a one-time token, so never send a referrer.
  if (pathname === EMBED_PATH) {
    headers.set("referrer-policy", "no-referrer");
    headers.set("cache-control", "no-store");
  }
}

/**
 * Same response with the framing rules applied. Some responses (redirects made
 * with Response.redirect, upstream fetches) have locked headers; those are
 * re-wrapped so the rules still apply instead of the request failing.
 */
export function withFrameHeaders(res: Response, hostname: string, pathname: string): Response {
  try {
    applyFrameHeaders(res.headers, hostname, pathname);
    return res;
  } catch {
    try {
      const headers = new Headers(res.headers);
      applyFrameHeaders(headers, hostname, pathname);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    } catch (error) {
      console.error("frame guard could not set headers", error);
      return res;
    }
  }
}
