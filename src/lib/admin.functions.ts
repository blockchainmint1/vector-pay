import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const createSchema = z.object({
  direction: z.enum(["topup", "cashout"]),
  status: z.enum(["pending", "completed", "failed", "cancelled"]).default("completed"),
  merchantName: z.string().trim().min(1).max(200),
  merchantEmail: z.string().trim().email().max(200).or(z.literal("")).optional().default(""),
  asset: z.string().trim().min(1).max(20).default("USDT"),
  assetAmount: z.number().nonnegative().max(1_000_000_000),
  usdAmount: z.number().nonnegative().max(1_000_000_000),
  rate: z.number().nonnegative().max(1_000_000_000).optional(),
  feeUsd: z.number().nonnegative().max(1_000_000).default(0),
  externalReference: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  occurredAt: z.string().trim().min(1).max(40).optional(),
});

const updateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "completed", "failed", "cancelled"]),
});

const deleteSchema = z.object({ id: z.string().uuid() });

const listSchema = z
  .object({
    direction: z.enum(["topup", "cashout"]).optional(),
    limit: z.number().int().min(1).max(200).default(100),
  })
  .default({ limit: 100 });

export const getAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    return { isAdmin: Boolean(data), userId: context.userId };
  });

export const listCryptoTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => listSchema.parse(data ?? { limit: 100 }))
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("crypto_transactions")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(data.limit);

    if (data.direction) query = query.eq("direction", data.direction);

    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const createCryptoTransaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => createSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("crypto_transactions")
      .insert({
        direction: data.direction,
        status: data.status,
        merchant_name: data.merchantName,
        merchant_email: data.merchantEmail || null,
        asset: data.asset.toUpperCase(),
        asset_amount: data.assetAmount,
        usd_amount: data.usdAmount,
        rate: data.rate ?? null,
        fee_usd: data.feeUsd,
        external_reference: data.externalReference || null,
        notes: data.notes || null,
        source: "manual",
        occurred_at: data.occurredAt ? new Date(data.occurredAt).toISOString() : new Date().toISOString(),
        created_by: context.userId,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return row;
  });

export const updateCryptoTransactionStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => updateSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("crypto_transactions")
      .update({ status: data.status })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const deleteCryptoTransaction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => deleteSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("crypto_transactions")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
