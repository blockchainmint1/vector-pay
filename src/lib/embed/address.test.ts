import { describe, expect, it } from "vitest";
import { addressDetailsInput, addressLookupInput, addressSuggestions, mailingAddress } from "./address";

const component = (type: string, longText: string, shortText?: string) => ({ types: [type], longText, ...(shortText ? { shortText } : {}) });
const parts = [component("street_number", "123"), component("route", "Main Street"), component("locality", "Austin"), component("administrative_area_level_1", "Texas", "TX"), component("postal_code", "78701"), component("country", "United States", "US"), component("subpremise", "4B")];
describe("mailing address suggestions", () => {
  it("fills street, city, state and ZIP without changing the separate apartment", () => {
    const selected = mailingAddress({ addressComponents: parts });
    expect({ addressLine2: "Suite 9", ...selected }).toEqual({ addressLine1: "123 Main Street", addressLine2: "Suite 9", city: "Austin", state: "TX", postalCode: "78701" });
  });
  it("does not overwrite manual fields with an incomplete address", () => {
    expect(mailingAddress({ addressComponents: parts.filter((p) => !p.types.includes("postal_code")) })).toBeNull();
    expect(mailingAddress({ addressComponents: parts.filter((p) => !p.types.includes("street_number")) })).toBeNull();
  });
  it("refuses a non-US address and malformed provider data", () => {
    expect(mailingAddress({ addressComponents: [...parts.filter((p) => !p.types.includes("country")), component("country", "Canada", "CA")] })).toBeNull();
    expect(mailingAddress({})).toBeNull();
  });
  it("supports a locality fallback and returns at most five suggestions", () => {
    expect(mailingAddress({ addressComponents: [...parts.filter((p) => !p.types.includes("locality")), component("sublocality_level_1", "Brooklyn")] })?.city).toBe("Brooklyn");
    expect(addressSuggestions({ suggestions: Array.from({ length: 8 }, (_, i) => ({ placePrediction: { placeId: `id${i}`, text: { text: "An address" } } })) })).toHaveLength(5);
    expect(addressSuggestions({ suggestions: [{ placePrediction: { placeId: "../bad", text: { text: "bad" } } }] })).toEqual([]);
  });
  it("bounds lookup inputs and rejects arbitrary upstream paths", () => {
    const base = { session: "s".repeat(43), interaction: "11111111-1111-4111-8111-111111111111" };
    expect(addressLookupInput.safeParse({ ...base, query: "12" }).success).toBe(false);
    expect(addressLookupInput.safeParse({ ...base, query: "x".repeat(201) }).success).toBe(false);
    expect(addressDetailsInput.safeParse({ ...base, placeId: "../../secrets" }).success).toBe(false);
  });
});