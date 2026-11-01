// Signed-in customer: TSD sweep cash-out. Only public data crosses this boundary —
// never a recovery phrase or private key.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const addr = z.string().trim().regex(/^T[1-9A-HJ-NP-Za-km-z]{25,40}$/);

export const prepareTsdSweep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ address: addr }).parse(d))
  .handler(async ({ data, context }) => {
    const { prepareSweep } = await import("./sweep.server");
    return prepareSweep(context.userId, data.address);
  });

export const submitTsdSweep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        reference: z.string().max(40),
        from: addr,
        tsd: z.string().regex(/^\d+(\.\d{1,8})?$/),
        signedHex: z.string().regex(/^[0-9a-f]+$/i).max(20000),
        proofSignature: z.string().max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { submitSweep } = await import("./sweep.server");
    return submitSweep(context.userId, data);
  });

export const getTsdSweepStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ reference: z.string().max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    const { sweepStatus } = await import("./sweep.server");
    return sweepStatus(context.userId, data.reference);
  });
