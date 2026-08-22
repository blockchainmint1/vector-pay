import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const revealSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(3).max(300),
});

const exportSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
  effectiveDays: z.number().int().min(0).max(10).default(1),
  markSubmitted: z.boolean().default(true),
});

export const revealAchDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => revealSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, revealBankDetails } = await import("./ach.server");
    await requireAdmin(context);
    return revealBankDetails(data.id, data.reason, context.userId);
  });

export const listAchExportQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdmin, exportQueue } = await import("./ach.server");
    await requireAdmin(context);
    return exportQueue();
  });

export const exportNachaBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => exportSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { requireAdmin, buildBatch } = await import("./ach.server");
    await requireAdmin(context);
    return buildBatch(data.ids, data.effectiveDays, data.markSubmitted, context.userId);
  });

export const listAchAccessLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdmin, accessLog } = await import("./ach.server");
    await requireAdmin(context);
    return accessLog();
  });
