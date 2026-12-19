/**
 * Which wallet orders carry VectorPay's percentage fee.
 *
 * BeeKeeper cash-outs (TSD, USDC, USDT) are fee-free: no 1%, whatever the
 * account's fee tier says and whatever fee the wallet sends with the order.
 * Top-ups, and other partners' cash-outs, keep their tier pricing.
 */
export const FEE_FREE_CASHOUT_SOURCES: readonly string[] = ["beekeeper"];

export function isFeeFreeCashout(source: string, direction: string): boolean {
  return direction === "cashout" && FEE_FREE_CASHOUT_SOURCES.includes(source);
}

/** The fee tier an order is stored and paid out with. */
export function orderFeeTier(
  source: string,
  direction: string,
  tier: { feeBps: number; discountBps: number },
): { feeBps: number; discountBps: number } {
  return isFeeFreeCashout(source, direction) ? { feeBps: 0, discountBps: 0 } : tier;
}

/**
 * The fee in dollars for a new wallet order. `usdAmount` is the gross total;
 * a fee the wallet quotes is honoured except on fee-free cash-outs.
 */
export function orderFeeUsd(
  source: string,
  direction: string,
  usdAmount: number,
  tier: { feeBps: number; discountBps: number },
  quotedFeeUsd?: number,
): number {
  if (isFeeFreeCashout(source, direction)) return 0;
  if (quotedFeeUsd !== undefined && Number.isFinite(quotedFeeUsd)) return quotedFeeUsd;
  const netBps = Math.max(0, tier.feeBps - tier.discountBps);
  if (netBps === 0) return 0;
  return Math.round((usdAmount * netBps * 100) / (10000 + netBps)) / 100;
}
