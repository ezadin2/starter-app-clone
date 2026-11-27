export interface VehicleRequiredFields {
  make: string | null;
  model: string | null;
  year: number | null;
  seats: number | null;
}

/** Returns the required vehicle details that are blank or not numeric. */
export function missingVehicleRequiredFields(fields: VehicleRequiredFields): string[] {
  const missing: string[] = [];
  if (!fields.make?.trim()) missing.push("make");
  if (!fields.model?.trim()) missing.push("model");
  if (fields.year === null || !Number.isFinite(fields.year)) missing.push("year");
  if (fields.seats === null || !Number.isFinite(fields.seats)) missing.push("seats");
  return missing;
}

/** Contact phone is required on listing forms: blank or whitespace-only values are rejected. */
export function isContactPhoneProvided(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

/** Ethiopian mobile numbers: 09XXXXXXXX, 07XXXXXXXX, or +2519/+2517 followed by 8 digits. Spaces and dashes are ignored. */
export function isValidEthiopianPhone(value: string | null | undefined): boolean {
  const v = (value ?? "").replace(/[\s-]/g, "");
  return /^(\+251|0)[79]\d{8}$/.test(v);
}

/** Sensible price bounds (ETB) per pricing unit. */
export const PRICE_LIMITS = {
  month: { min: 500, max: 1_000_000 },
  day: { min: 100, max: 200_000 },
} as const;

/** Returns an error message when the price is outside the allowed range for its unit, otherwise null. */
export function priceLimitError(price: number | null, unit: "month" | "day"): string | null {
  const { min, max } = PRICE_LIMITS[unit];
  if (price === null || !Number.isFinite(price)) return "Enter a price.";
  if (price < min || price > max) {
    return `Price per ${unit} must be between ${min.toLocaleString("en")} and ${max.toLocaleString("en")} ETB.`;
  }
  return null;
}

/** Only available, approved listings that aren't already featured can be featured. */
export function canFeatureListing(l: { status: string; premium?: boolean | null; available?: boolean | null }): boolean {
  return l.status === "approved" && !l.premium && l.available !== false;
}

/** Renter-facing search hides listings the owner has marked unavailable. */
export function isPubliclyAvailable(l: { available?: boolean | null }): boolean {
  return l.available !== false;
}
