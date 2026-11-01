import { describe, expect, it } from "vitest";
import { hex } from "@scure/base";
import { Transaction } from "@scure/btc-signer";
import {
  buildSweepTx, checkSignedSweep, deriveTxcKey, p2pkhScript, signSweepTx, signTxcMessage, sweepProofMessage, tsdUnits,
} from "./sweep-tx";
import { buildProofMessage, verifyTxcMessage } from "./verify.server";

const WORDS = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const DEPOSIT = "TdQdbixtqGqKL1S1MxPrZ7pXDyesTQCTck";

function signed(from: string, priv: Uint8Array, sats = 100_000) {
  const { tx } = buildSweepTx({
    utxos: [{ txid: "9573726df81ddb1c120c9737a477ecd48ccb73ef73ea850caa156abd7d639861", vout: 1, script: hex.encode(p2pkhScript(from)), sats }],
    from, deposit: DEPOSIT, units: tsdUnits("12.5"), feeRateSatPerByte: 10,
  });
  return signSweepTx(tx, priv);
}

describe("TSD sweep transaction", () => {
  const k = deriveTxcKey(WORDS);

  it("derives a TEXITcoin T-address", () => {
    expect(k.address.startsWith("T")).toBe(true);
  });

  it("server accepts a correctly built sweep and gets the same txid", () => {
    const s = signed(k.address, k.privateKey);
    expect(checkSignedSweep(s.hex, { from: k.address, deposit: DEPOSIT, units: tsdUnits("12.5") })).toBe(s.txid);
  });

  it("server rejects a sweep for a different TSD amount", () => {
    const s = signed(k.address, k.privateKey);
    expect(() => checkSignedSweep(s.hex, { from: k.address, deposit: DEPOSIT, units: tsdUnits("13") })).toThrow();
  });

  it("server rejects a sweep that pays someone other than our deposit address", () => {
    const s = signed(k.address, k.privateKey);
    const other = deriveTxcKey("legal winner thank year wave sausage worth useful legal winner thank yellow").address;
    expect(() => checkSignedSweep(s.hex, { from: k.address, deposit: other, units: tsdUnits("12.5") })).toThrow();
  });

  it("drops change below dust instead of creating it", () => {
    const s = signed(k.address, k.privateKey, 10_000);
    expect(Transaction.fromRaw(hex.decode(s.hex), { allowUnknownOutputs: true }).outputsLength).toBe(2);
  });

  it("refuses when there isn't enough TXC for the network fee", () => {
    expect(() => signed(k.address, k.privateKey, 6_000)).toThrow(/TEXITcoin/);
  });

  it("ownership proof signed in the browser verifies on the server", () => {
    const msg = sweepProofMessage("VPS-TEST", k.address, DEPOSIT, "ab".repeat(32));
    expect(msg).toBe(buildProofMessage("VPS-TEST", { chain: "txc", asset: "TSD", from_address: k.address, destination_address: DEPOSIT, txids: ["ab".repeat(32)] }));
    expect(verifyTxcMessage(k.address, msg, signTxcMessage(k.privateKey, msg))).toBe(true);
  });
});
