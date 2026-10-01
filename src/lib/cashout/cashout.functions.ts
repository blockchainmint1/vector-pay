import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const idSchema = z.object({ id: z.string().uuid() });

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
}

export const listCashoutTransfers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("cashout_transfers")
      .select("id, chain, asset, from_address, to_address, txid, claimed_usd, claimed_amount, checks, credited_amount, status, verified_at")
      .eq("transaction_id", data.id)
      .order("created_at");
    if (error) throw new Error(error.message);
    return { rows: JSON.parse(JSON.stringify(rows ?? [])) as Array<Record<string, string | number | null | Array<Record<string, string>>>> };
  });

export const recheckCashoutDeposits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => idSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { verifyCashoutOrder } = await import("./verify.server");
    return verifyCashoutOrder(data.id);
  });

/** Public deposit addresses only — paste these into Beekeeper's CASHOUT_DEPOSIT_ADDRESSES. */
export const getDepositAddresses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { allDepositAddresses } = await import("./deposit-addresses.server");
    return { addresses: allDepositAddresses() };
  });

/** Live treasury balances reconciled against credited deposits. */
export const getTreasuryReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { treasuryReport } = await import("./treasury.server");
    return JSON.parse(JSON.stringify(await treasuryReport(supabaseAdmin))) as Awaited<ReturnType<typeof treasuryReport>>;
  });
