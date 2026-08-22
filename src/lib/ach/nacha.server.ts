/**
 * NACHA (ACH) file builder — PPD debit entries.
 *
 * Server-only. Consumes decrypted bank details, emits a fixed-width 94-char
 * record file that can be uploaded to the ODFI / bank portal.
 */

export type NachaEntry = {
  /** 9-digit ABA routing number of the customer's bank (RDFI). */
  routing: string;
  /** Full DFI account number. */
  account: string;
  /** "checking" | "savings" — anything else is treated as checking. */
  accountType?: string | null;
  /** Debit amount in dollars. */
  amount: number;
  /** Account holder name shown on the entry. */
  individualName: string;
  /** Order reference, carried as the individual id. */
  individualId: string;
};

export type NachaConfig = {
  immediateDestination: string; // ODFI routing (9 digits)
  immediateOrigin: string; // company/originator id (10 chars, often 1 + EIN)
  destinationName: string; // bank name
  originName: string; // our company name
  companyName: string; // 16 chars max, appears on customer statement
  companyId: string; // 10 chars, usually 1 + EIN
  odfiId: string; // first 8 digits of ODFI routing
  entryDescription: string; // 10 chars max, e.g. "CRYPTO BUY"
};

const REQUIRED = [
  "ACH_IMMEDIATE_DESTINATION",
  "ACH_IMMEDIATE_ORIGIN",
  "ACH_DESTINATION_NAME",
  "ACH_ORIGIN_NAME",
  "ACH_COMPANY_NAME",
  "ACH_COMPANY_ID",
] as const;

export function missingNachaSecrets(): string[] {
  return REQUIRED.filter((k) => !(process.env[k] ?? "").trim());
}

export function nachaConfigFromEnv(): NachaConfig {
  const missing = missingNachaSecrets();
  if (missing.length) {
    throw new Error(
      `ACH originator details are not configured yet. Missing: ${missing.join(", ")}`,
    );
  }
  const destination = digits(process.env["ACH_IMMEDIATE_DESTINATION"]!).slice(0, 9);
  return {
    immediateDestination: destination,
    immediateOrigin: (process.env["ACH_IMMEDIATE_ORIGIN"] ?? "").trim(),
    destinationName: (process.env["ACH_DESTINATION_NAME"] ?? "").trim(),
    originName: (process.env["ACH_ORIGIN_NAME"] ?? "").trim(),
    companyName: (process.env["ACH_COMPANY_NAME"] ?? "").trim(),
    companyId: (process.env["ACH_COMPANY_ID"] ?? "").trim(),
    odfiId: (process.env["ACH_ODFI_ID"] ?? destination).replace(/\D/g, "").slice(0, 8),
    entryDescription: (process.env["ACH_ENTRY_DESCRIPTION"] ?? "CRYPTO BUY").trim(),
  };
}

/* ─── field helpers ─────────────────────────────────────────────────── */

const digits = (v: string) => v.replace(/\D/g, "");
const alpha = (v: string, len: number) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9 .,&'\-/]/g, " ")
    .slice(0, len)
    .padEnd(len, " ");
const num = (v: number | string, len: number) =>
  String(typeof v === "number" ? Math.round(v) : digits(v)).slice(-len).padStart(len, "0");

function yymmdd(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
}
function hhmm(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

/** Next banking day (skips Sat/Sun) offset from today. */
export function nextBankingDay(offsetDays = 1, from = new Date()): Date {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  let added = 0;
  while (added < offsetDays) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return d;
}

function transactionCode(accountType?: string | null) {
  const t = (accountType ?? "").toLowerCase();
  return t.includes("saving") ? "37" : "27"; // debit to savings / checking
}

/* ─── builder ───────────────────────────────────────────────────────── */

export function buildNachaFile(opts: {
  entries: NachaEntry[];
  config: NachaConfig;
  batchNumber: number;
  effectiveDate: Date;
  fileIdModifier?: string;
  createdAt?: Date;
}): { content: string; entryCount: number; totalCents: number; effectiveDate: string } {
  const { entries, config, batchNumber } = opts;
  if (entries.length === 0) throw new Error("No authorized orders to export.");

  const now = opts.createdAt ?? new Date();
  const serviceClass = "225"; // debits only
  const lines: string[] = [];

  // 1 — File header
  lines.push(
    [
      "101",
      " " + num(config.immediateDestination, 9),
      num(config.immediateOrigin.replace(/\D/g, ""), 10),
      yymmdd(now),
      hhmm(now),
      (opts.fileIdModifier ?? "A").slice(0, 1).toUpperCase(),
      "094",
      "10",
      "1",
      alpha(config.destinationName, 23),
      alpha(config.originName, 23),
      alpha("", 8),
    ].join(""),
  );

  // 5 — Batch header
  lines.push(
    [
      "5",
      serviceClass,
      alpha(config.companyName, 16),
      alpha("", 20),
      alpha(config.companyId, 10),
      "PPD",
      alpha(config.entryDescription, 10),
      yymmdd(now),
      yymmdd(opts.effectiveDate),
      "   ",
      "1",
      num(config.odfiId, 8),
      num(batchNumber, 7),
    ].join(""),
  );

  // 6 — Entry details
  let totalCents = 0;
  let hash = 0;
  entries.forEach((entry, i) => {
    const routing = num(digits(entry.routing), 9);
    const cents = Math.round(entry.amount * 100);
    totalCents += cents;
    hash += Number(routing.slice(0, 8));
    lines.push(
      [
        "6",
        transactionCode(entry.accountType),
        routing.slice(0, 8),
        routing.slice(8, 9),
        alpha(digits(entry.account) || entry.account, 17),
        num(cents, 10),
        alpha(entry.individualId, 15),
        alpha(entry.individualName, 22),
        "  ",
        "0",
        num(config.odfiId, 8) + num(i + 1, 7),
      ].join(""),
    );
  });

  // 8 — Batch control
  lines.push(
    [
      "8",
      serviceClass,
      num(entries.length, 6),
      num(hash, 10),
      num(totalCents, 12),
      num(0, 12),
      alpha(config.companyId, 10),
      alpha("", 19),
      alpha("", 6),
      num(config.odfiId, 8),
      num(batchNumber, 7),
    ].join(""),
  );

  // 9 — File control
  const blockCount = Math.ceil((lines.length + 1) / 10);
  lines.push(
    [
      "9",
      num(1, 6),
      num(blockCount, 6),
      num(entries.length, 8),
      num(hash, 10),
      num(totalCents, 12),
      num(0, 12),
      alpha("", 39),
    ].join(""),
  );

  // Pad to a full 10-record block with filler records
  while (lines.length % 10 !== 0) lines.push("9".repeat(94));

  const bad = lines.find((l) => l.length !== 94);
  if (bad) throw new Error(`Internal ACH format error (record length ${bad.length}).`);

  return {
    content: lines.join("\n") + "\n",
    entryCount: entries.length,
    totalCents,
    effectiveDate: opts.effectiveDate.toISOString().slice(0, 10),
  };
}
