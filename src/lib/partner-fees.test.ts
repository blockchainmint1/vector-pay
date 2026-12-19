import { describe, expect, it } from "vitest";
import { orderFeeTier, orderFeeUsd } from "./partner-fees";

const standard = { feeBps: 100, discountBps: 0 };

describe("wallet order pricing", () => {
  it("BeeKeeper cash-outs carry no 1% fee: $5 pays out $5", () => {
    expect(orderFeeUsd("beekeeper", "cashout", 5, standard)).toBe(0);
    expect(orderFeeTier("beekeeper", "cashout", standard)).toEqual({ feeBps: 0, discountBps: 0 });
  });

  it("a fee the wallet still quotes on a BeeKeeper cash-out is ignored", () => {
    expect(orderFeeUsd("beekeeper", "cashout", 5, standard, 0.05)).toBe(0);
  });

  it("BeeKeeper top-up pricing is unchanged: 1% backed out of the total", () => {
    expect(orderFeeUsd("beekeeper", "topup", 101, standard)).toBe(1);
    expect(orderFeeTier("beekeeper", "topup", standard)).toEqual(standard);
    expect(orderFeeUsd("beekeeper", "topup", 101, standard, 2)).toBe(2);
  });

  it("other wallets' cash-outs keep their tier pricing", () => {
    expect(orderFeeUsd("cryptopop", "cashout", 101, standard)).toBe(1);
    expect(orderFeeTier("cryptopop", "cashout", standard)).toEqual(standard);
  });
});
