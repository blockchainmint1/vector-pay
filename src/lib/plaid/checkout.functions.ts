// Public checkout server functions. Thin wrappers only.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { AuthorizeResult, BankSummary, CheckoutOrder } from "./types";

const referenceSchema = z.object({ reference: z.string().trim().min(6).max(200) });

export const getCheckoutStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { checkoutStatus } = await import("./checkout.server");
  return checkoutStatus();
});

export const getCheckoutOrder = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => referenceSchema.parse(data))
  .handler(async ({ data }): Promise<CheckoutOrder> => {
    const { getOrder } = await import("./checkout.server");
    return getOrder(data.reference);
  });

export const createCheckoutLinkToken = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    referenceSchema.extend({ redirectUri: z.string().url().max(500).optional() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { startBankLink } = await import("./checkout.server");
    return startBankLink(data.reference, data.redirectUri);
  });

export const verifyCheckoutBank = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        publicToken: z.string().trim().min(10).max(400),
        accountId: z.string().trim().max(128).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }): Promise<BankSummary> => {
    const { verifyBank } = await import("./checkout.server");
    return verifyBank(data.publicToken, data.accountId);
  });

export const authorizeCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    referenceSchema
      .extend({
        sealedRef: z.string().min(20).max(12000),
        acceptedDisclaimers: z.array(z.string().max(600)).min(1).max(40),
      })
      .parse(data),
  )
  .handler(async ({ data }): Promise<AuthorizeResult> => {
    const { authorizeDebit, authorizePayout, getOrder } = await import("./checkout.server");
    const order = await getOrder(data.reference);
    const input = {
      reference: data.reference,
      sealedRef: data.sealedRef,
      acceptedDisclaimers: data.acceptedDisclaimers,
    };
    return order.direction === "cashout" ? authorizePayout(input) : authorizeDebit(input);
  });

export const authorizeSavedCheckout = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    referenceSchema
      .extend({ acceptedDisclaimers: z.array(z.string().max(600)).min(1).max(40) })
      .parse(data),
  )
  .handler(async ({ data }): Promise<AuthorizeResult> => {
    const { authorizeSavedPayout } = await import("./checkout.server");
    return authorizeSavedPayout(data);
  });

export const reportCheckoutDeposit = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    referenceSchema.extend({ txid: z.string().trim().min(8).max(200) }).parse(data),
  )
  .handler(async ({ data }): Promise<CheckoutOrder> => {
    const { reportDeposit } = await import("./checkout.server");
    return reportDeposit({ reference: data.reference, txid: data.txid });
  });
