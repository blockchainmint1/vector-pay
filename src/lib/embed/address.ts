import { z } from "zod";

export const addressLookupInput = z.object({
  session: z.string().trim().min(20).max(200),
  interaction: z.string().uuid(),
  query: z.string().trim().min(3).max(200),
});
export const addressDetailsInput = addressLookupInput.omit({ query: true }).extend({
  placeId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
});
export type AddressSuggestion = { id: string; text: string };
export type MailingAddress = { addressLine1: string; city: string; state: string; postalCode: string };

const component = z.object({ longText: z.string(), shortText: z.string().optional(), types: z.array(z.string()) });
const details = z.object({ addressComponents: z.array(component) });
export function mailingAddress(value: unknown): MailingAddress | null {
  const parsed = details.safeParse(value);
  if (!parsed.success) return null;
  const parts = parsed.data.addressComponents;
  const get = (type: string, short = false) => {
    const p = parts.find((v) => v.types.includes(type));
    return (short ? p?.shortText : p?.longText) ?? p?.longText ?? "";
  };
  if (get("country", true) !== "US") return null;
  const city = get("locality") || get("postal_town") || get("sublocality_level_1");
  const addressLine1 = [get("street_number"), get("route")].filter(Boolean).join(" ");
  const state = get("administrative_area_level_1", true);
  const postalCode = get("postal_code");
  // Partial predictions never overwrite a customer's entered address.
  if (!get("street_number") || !get("route") || !city || !/^[A-Z]{2}$/.test(state) || !/^\d{5}$/.test(postalCode)) return null;
  return { addressLine1, city, state, postalCode };
}
export function addressSuggestions(value: unknown): AddressSuggestion[] {
  const parsed = z.object({ suggestions: z.array(z.object({
    placePrediction: z.object({ placeId: z.string(), text: z.object({ text: z.string() }) }).optional(),
  })).optional() }).safeParse(value);
  if (!parsed.success) return [];
  return (parsed.data.suggestions ?? []).flatMap(({ placePrediction: p }) =>
    p && /^[A-Za-z0-9_-]{1,200}$/.test(p.placeId) ? [{ id: p.placeId, text: p.text.text.slice(0, 300) }] : [],
  ).slice(0, 5);
}
