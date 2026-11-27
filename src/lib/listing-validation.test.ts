import { describe, expect, it } from "vitest";
import { isContactPhoneProvided, missingVehicleRequiredFields } from "./listing-validation";

const completeVehicle = { make: "Toyota", model: "RAV4", year: 2024, seats: 5 };

describe("required vehicle listing details", () => {
  it("requires a make", () => {
    expect(missingVehicleRequiredFields({ ...completeVehicle, make: "  " })).toEqual(["make"]);
  });

  it("requires a model", () => {
    expect(missingVehicleRequiredFields({ ...completeVehicle, model: "" })).toEqual(["model"]);
  });

  it("requires a year", () => {
    expect(missingVehicleRequiredFields({ ...completeVehicle, year: null })).toEqual(["year"]);
  });

  it("requires seats", () => {
    expect(missingVehicleRequiredFields({ ...completeVehicle, seats: null })).toEqual(["seats"]);
  });

  it("accepts all four details when provided", () => {
    expect(missingVehicleRequiredFields(completeVehicle)).toEqual([]);
  });
});

describe("isContactPhoneProvided", () => {
  it("rejects blank or whitespace-only phone", () => {
    expect(isContactPhoneProvided("")).toBe(false);
    expect(isContactPhoneProvided("   ")).toBe(false);
    expect(isContactPhoneProvided(null)).toBe(false);
  });
  it("accepts a phone number", () => {
    expect(isContactPhoneProvided("0912345678")).toBe(true);
  });
});

import { canFeatureListing, isPubliclyAvailable, isValidEthiopianPhone, priceLimitError } from "./listing-validation";

describe("isValidEthiopianPhone (OWN-02)", () => {
  it("rejects non-numbers like abc", () => expect(isValidEthiopianPhone("abc")).toBe(false));
  it("rejects too-short numbers", () => expect(isValidEthiopianPhone("09123")).toBe(false));
  it("accepts 09 and +2519 numbers", () => {
    expect(isValidEthiopianPhone("0912345678")).toBe(true);
    expect(isValidEthiopianPhone("+251 912 345 678")).toBe(true);
  });
});

describe("priceLimitError (OWN-03)", () => {
  it("rejects monthly rent below 500 ETB", () => expect(priceLimitError(499, "month")).not.toBeNull());
  it("rejects monthly rent above 1,000,000 ETB", () => expect(priceLimitError(1_000_001, "month")).not.toBeNull());
  it("rejects daily price above 200,000 ETB", () => expect(priceLimitError(200_001, "day")).not.toBeNull());
  it("accepts a normal daily price", () => expect(priceLimitError(3000, "day")).toBeNull());
});

describe("availability rules (OWN-04, OWN-07)", () => {
  it("hides unavailable listings from renters", () => expect(isPubliclyAvailable({ available: false })).toBe(false));
  it("cannot feature an unavailable listing", () =>
    expect(canFeatureListing({ status: "approved", premium: false, available: false })).toBe(false));
  it("can feature an available approved listing", () =>
    expect(canFeatureListing({ status: "approved", premium: false, available: true })).toBe(true));
});
