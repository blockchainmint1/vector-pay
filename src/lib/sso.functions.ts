// "Sign in with Honest Money": verifies the HME SSO ticket and hands back a
// one-time sign-in token for this site's own session.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const redeemSsoTicket = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      token: z.string().min(20).max(4000),
      ref: z.string().max(40).regex(/^[a-z0-9_-]*$/).optional(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { verifyTicket } = await import("./sso.server");
    return verifyTicket(data.token, data.ref);
  });
