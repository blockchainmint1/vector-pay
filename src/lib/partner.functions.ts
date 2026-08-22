import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const feeTierSchema = z.object({
  accountRef: z.string().trim().min(1).max(200),
  label: z.string().trim().max(200).optional().default(""),
  feeBps: z.number().int().min(0).max(10000),
  discountBps: z.number().int().min(0).max(10000).default(0),
  notes: z.string().trim().max(2000).optional().default(""),
});

const idSchema = z.object({ id: z.string().uuid() });

const clientSchema = z.object({
  name: z.string().trim().min(1).max(200),
  callbackUrl: z.string().trim().url().max(500).or(z.literal("")).optional().default(""),
});

export const listFeeTiers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("fee_tiers")
      .select("*")
      .order("account_ref", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const upsertFeeTier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => feeTierSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("fee_tiers")
      .upsert(
        {
          account_ref: data.accountRef,
          label: data.label || null,
          fee_bps: data.feeBps,
          discount_bps: data.discountBps,
          notes: data.notes || null,
        },
        { onConflict: "account_ref" },
      )
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteFeeTier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => idSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("fee_tiers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const listApiClients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("api_clients")
      .select("id, name, key_prefix, callback_url, active, created_at, last_used_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createApiClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => clientSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Not authorised");

    const { generateApiKey, generateCallbackSecret } = await import("@/lib/partner-api.server");
    const { key, prefix, keyHash } = generateApiKey();
    const callbackSecret = generateCallbackSecret();

    const { data: row, error } = await context.supabase
      .from("api_clients")
      .insert({
        name: data.name,
        key_prefix: prefix,
        key_hash: keyHash,
        callback_url: data.callbackUrl || null,
        callback_secret: callbackSecret,
      })
      .select("id, name, key_prefix, callback_url, active, created_at")
      .single();

    if (error) throw new Error(error.message);
    // The plaintext key and callback secret are returned once and never stored readably.
    return { client: row, apiKey: key, callbackSecret };
  });

export const setApiClientActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => idSchema.extend({ active: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("api_clients")
      .update({ active: data.active })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const deleteApiClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => idSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("api_clients").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
