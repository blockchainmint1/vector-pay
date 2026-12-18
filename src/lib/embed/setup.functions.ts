// Server functions for the in-wallet bank setup form (/embed/setup). There is
// no sign-in here: every call carries the one-time session token, and the bank
// calls also carry the proof given to the browser that confirmed the email code.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { EMBED_SETUP_URL } from "./setup-rules";

const token = z.string().trim().min(20).max(200);
const proof = z.string().trim().min(20).max(200);

const profile = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  addressLine1: z.string().trim().min(3).max(200),
  addressLine2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(50),
  postalCode: z.string().trim().min(3).max(20),
});

export const getSetupState = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ session: token, proof: proof.optional() }).parse(d))
  .handler(async ({ data }) => {
    const { setupState } = await import("./setup.server");
    return setupState(data.session, data.proof);
  });

export const sendSetupCodeFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ session: token, profile: profile.optional() }).parse(d))
  .handler(async ({ data }) => {
    const { sendSetupCode } = await import("./setup.server");
    try {
      return { ok: true as const, ...(await sendSetupCode(data.session, data.profile)) };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Couldn't send the code." };
    }
  });

export const confirmSetupCodeFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ session: token, code: z.string().trim().regex(/^\d{6}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { confirmSetupCode } = await import("./setup.server");
    try {
      return { ok: true as const, ...(await confirmSetupCode(data.session, data.code)) };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Couldn't check the code." };
    }
  });

export const startSetupBankFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    // Banks that sign in on their own site return to this one fixed address.
    z.object({ session: token, proof, redirect: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { startSetupBank } = await import("./setup.server");
    try {
      return { ok: true as const, ...(await startSetupBank(data.session, data.proof, data.redirect ? EMBED_SETUP_URL : undefined)) };
    } catch (e) {
      console.error("embed setup: bank start failed", e);
      return { ok: false as const, error: e instanceof Error ? e.message : "Couldn't open the bank connection." };
    }
  });

export const finishSetupBankFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ session: token, proof, publicToken: z.string().trim().min(10).max(400), accountId: z.string().trim().max(128).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { finishSetupBank } = await import("./setup.server");
    try {
      return { ok: true as const, state: await finishSetupBank(data.session, data.proof, data.publicToken, data.accountId) };
    } catch (e) {
      console.error("embed setup: bank save failed", e);
      return { ok: false as const, error: e instanceof Error ? e.message : "Couldn't save your bank." };
    }
  });
