import { createServerFn } from "@tanstack/react-start";
import { addressDetailsInput, addressLookupInput } from "./address";

export const suggestSetupAddressFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => addressLookupInput.parse(d))
  .handler(async ({ data }) => {
    const { suggestSetupAddress } = await import("./address.server");
    try { return { ok: true as const, suggestions: await suggestSetupAddress(data.session, data.query, data.interaction) }; }
    catch { return { ok: false as const, error: "Address suggestions aren't available. Please enter your address manually." }; }
  });
export const selectSetupAddressFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => addressDetailsInput.parse(d))
  .handler(async ({ data }) => {
    const { selectSetupAddress } = await import("./address.server");
    try { return { ok: true as const, address: await selectSetupAddress(data.session, data.placeId, data.interaction) }; }
    catch { return { ok: false as const, error: "Couldn't fill that address. Please enter it manually." }; }
  });
