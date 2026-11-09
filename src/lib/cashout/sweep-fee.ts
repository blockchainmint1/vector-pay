// TSD sweep cash-out pricing: one free ACH per calendar week (Sunday–Saturday,
// Montana time); each extra ACH that week costs a flat fee taken out of the payout.
// No percentage fee applies to sweep cash-outs.

export const SWEEP_EXTRA_ACH_FEE_USD = 5;
export const SWEEP_TIMEZONE = "America/Denver";

function tzOffsetMs(t: number, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  const asUtc = Date.UTC(+p["year"]!, +p["month"]! - 1, +p["day"]!, +p["hour"]!, +p["minute"]!, +p["second"]!);
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** Sunday 00:00 (in `timeZone`) of the week containing `now`, as a UTC Date. */
export function sweepWeekStart(now: Date, timeZone = SWEEP_TIMEZONE): Date {
  const local = new Date(now.getTime() + tzOffsetMs(now.getTime(), timeZone));
  const guess = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - local.getUTCDay());
  return new Date(guess - tzOffsetMs(guess, timeZone));
}

/** Flat fee for a new sweep cash-out given how many the customer already made this week. */
export function sweepAchFee(priorThisWeek: number): number {
  return priorThisWeek > 0 ? SWEEP_EXTRA_ACH_FEE_USD : 0;
}

export function sweepQuote(tsdAmount: number, priorThisWeek: number) {
  const fee = sweepAchFee(priorThisWeek);
  const payout = Math.max(0, Math.round((tsdAmount - fee) * 100) / 100);
  return { fee, payout, free: fee === 0 };
}

/** Review trigger: this order alone, or the customer's rolling 7-day total including it, is over the threshold. */
export function sweepNeedsReview(orderPayout: number, prior7DayPayouts: number, threshold = 2500) {
  return orderPayout > threshold || prior7DayPayouts + orderPayout > threshold;
}
