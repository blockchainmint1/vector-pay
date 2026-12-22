import { addressSuggestions, mailingAddress } from "./address";
import { requireAddressSetupSession } from "./setup.server";

const GATEWAY = "https://connector-gateway.lovable.dev/google_maps/places/v1";
async function places(path: string, mask: string, body?: object) {
  // Google's own server key (Places API enabled). When set, Google is called directly, with no gateway in between.
  const direct = process.env["GOOGLE_PLACES_API_KEY"] || undefined;
  const key = process.env["GOOGLE_MAPS_API_KEY"];
  const auth = process.env["LOVABLE_API_KEY"];
  if (!direct && (!key || !auth)) throw new Error("Address suggestions aren't available. Please enter your address manually.");
  const response = await fetch(`${direct ? "https://places.googleapis.com/v1" : GATEWAY}/${path}`, {
    method: body ? "POST" : "GET",
    headers: direct
      ? { "X-Goog-Api-Key": direct, "Content-Type": "application/json", "X-Goog-FieldMask": mask }
      : { Authorization: `Bearer ${auth}`, "X-Connection-Api-Key": key!, "Content-Type": "application/json", "X-Goog-FieldMask": mask },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    // Provider errors can echo address text. Never log the body or credentials.
    if (response.status === 403) {
      const value = await response.json().catch(() => null);
      const reason = value?.error?.details?.find((v: { reason?: string }) => v.reason)?.reason;
      console.error("Address lookup denied", reason === "API_KEY_HTTP_REFERRER_BLOCKED" ? "server key is website-restricted" : reason === "API_KEY_SERVICE_BLOCKED" ? "Places API not allowed" : "check connector permissions");
    } else console.error("Address lookup failed", response.status);
    throw new Error("Address suggestions aren't available. Please enter your address manually.");
  }
  return response.json() as Promise<unknown>;
}
export async function suggestSetupAddress(session: string, query: string, interaction: string) {
  // This bearer session originates only from a signed wallet start; it is not a Google token.
  await requireAddressSetupSession(session, "suggest");
  return addressSuggestions(await places("places:autocomplete", "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text", {
    input: query, sessionToken: interaction, includedRegionCodes: ["us"], includedPrimaryTypes: ["street_address", "premise", "subpremise"],
    locationBias: { rectangle: { low: { latitude: 24, longitude: -125 }, high: { latitude: 49.5, longitude: -66 } } },
  }));
}
export async function selectSetupAddress(session: string, placeId: string, interaction: string) {
  await requireAddressSetupSession(session, "details");
  const address = mailingAddress(await places(`places/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(interaction)}`, "addressComponents"));
  if (!address) throw new Error("That suggestion doesn't include a complete US mailing address. Please enter your address manually.");
  return address;
}
