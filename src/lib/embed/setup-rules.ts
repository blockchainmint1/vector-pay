// Rules for the bank setup form shown inside a wallet (/embed/setup). Pure, so
// they can be tested without a database.

/** The only site allowed to show the setup form in a frame. */
export const EMBED_PARENT_ORIGIN = "https://beekeeper.money";
/** Where the form lives. BeeKeeper refuses any other address. */
export const EMBED_SETUP_URL = "https://vector-pay.com/embed/setup";
export const EMBED_PATH = "/embed/setup";

export const SESSION_TTL_MS = 30 * 60 * 1000;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;
export const MAX_CODES_PER_SESSION = 5;
/** Shared across every session and server instance; a fresh link cannot reset these. */
export const MAX_CODES_PER_EMAIL_PER_HOUR = 5;
export const MAX_CODE_ATTEMPTS_PER_EMAIL = 10;
/** New setup windows per wallet customer in a rolling 24 hours, across all servers. */
export const MAX_SETUP_SESSIONS_PER_DAY = 10;

export type SetupStep = "expired" | "identify" | "bank" | "done";

/**
 * Which screen the form shows.
 * - A wallet ID that already has an account and a bank is finished.
 * - The bank step opens only for the browser that confirmed the emailed code
 *   in this session (it holds the proof).
 * - Everyone else starts by proving who they are.
 */
export function nextStep(s: { live: boolean; linked: boolean; hasBank: boolean; proofOk: boolean }): SetupStep {
  if (!s.live) return "expired";
  // Even "You're all set" confirms account and bank ownership. No linked
  // account reaches a post-code screen without this browser's email proof.
  if (!s.proofOk) return "identify";
  if (s.linked && s.hasBank) return "done";
  return "bank";
}

/** A wallet's public address as sent by the wallet's server. */
export function cleanWalletAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return /^[A-Za-z0-9]{20,100}$/.test(v) ? v : null;
}

/** The wallet's private customer ID. */
export function cleanAccountRef(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return v.length >= 8 && v.length <= 200 && /^[\x21-\x7e]+$/.test(v) ? v : null;
}

/** The setup address handed to the wallet: fixed site and path, token in the query only. */
export function setupUrl(token: string): string {
  return `${EMBED_SETUP_URL}?session=${encodeURIComponent(token)}`;
}

/**
 * A proof counts only while the wallet ID still belongs to the account that
 * earned it. If the link was removed and re-made for someone else, the old
 * browser must confirm the new owner's email before seeing anything.
 */
export function proofCountsFor(proofValid: boolean, sessionUserId: string | null, linkedUserId: string | null): boolean {
  if (!proofValid || !sessionUserId) return false;
  return linkedUserId === null || linkedUserId === sessionUserId;
}
