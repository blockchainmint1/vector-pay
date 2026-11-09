import { describe, expect, it } from "vitest";
import { sweepAchFee, sweepQuote, sweepWeekStart } from "./sweep-fee";

describe("sweep cash-out pricing", () => {
  it("first ACH of the week is free", () => {
    expect(sweepAchFee(0)).toBe(0);
  });

  it("a second ACH in the same week costs $5, taken out of the payout", () => {
    expect(sweepQuote(100, 1)).toEqual({ fee: 5, payout: 95, free: false });
  });

  it("no 1% fee: a free sweep pays out the full TSD amount", () => {
    expect(sweepQuote(1240, 0).payout).toBe(1240);
  });

  it("Saturday and the following Sunday fall in different weeks", () => {
    const sat = sweepWeekStart(new Date("2026-11-07T18:00:00Z")); // Sat Nov 7, Montana
    const sun = sweepWeekStart(new Date("2026-11-08T18:00:00Z")); // Sun Nov 8, Montana
    expect(sat.toISOString()).toBe("2026-11-01T06:00:00.000Z"); // Sun Nov 1 00:00 MST
    expect(sun.toISOString()).toBe("2026-11-08T07:00:00.000Z"); // Sun Nov 8 00:00 MST
  });

  it("late Saturday night Montana time is still the old week", () => {
    // 11:30pm Sat Nov 7 MST = 06:30 UTC Sun Nov 8
    expect(sweepWeekStart(new Date("2026-11-08T06:30:00Z")).toISOString()).toBe("2026-11-01T06:00:00.000Z");
  });
});

import { sweepNeedsReview } from "./sweep-fee";
describe("sweep review trigger ($2,500)", () => {
  it("reviews a single order over $2,500", () => expect(sweepNeedsReview(2500.01, 0)).toBe(true));
  it("does not review a lone $2,400 order", () => expect(sweepNeedsReview(2400, 0)).toBe(false));
  it("reviews the second $2,400 order in 7 days", () => expect(sweepNeedsReview(2400, 2400)).toBe(true));
});
