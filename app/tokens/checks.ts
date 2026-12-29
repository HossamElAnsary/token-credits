// Checks on what arrives, before any token rule runs.
// Pure functions with no imports: the browser uses them too, for the red line under a field.

export const MIN_AMOUNT = 1;
export const MAX_AMOUNT = 1_000_000;
export const MAX_NOTE = 60;

/** True for a whole number from 1 to 1,000,000: the only amounts a grant or a spend may have. */
export function isAmount(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= MIN_AMOUNT &&
    (value as number) <= MAX_AMOUNT
  );
}

/**
 * Reads an amount as it was typed. Spaces around it and leading zeros are fine;
 * a sign, a decimal point, a comma, an exponent or other digits than 0-9 are not.
 * Returns null for anything that is not a whole number from 1 to 1,000,000.
 */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[0-9]+$/.test(trimmed)) return null;

  const amount = Number(trimmed);
  return isAmount(amount) ? amount : null;
}

/**
 * The form of an idempotency key: 8 to 128 letters, digits, dashes or underscores.
 * A UUID fits. The server does not trust the key, it only checks its form.
 */
export function isKey(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(value);
}

/** A note as it is kept: trimmed, and null when nothing was typed. */
export function cleanNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** A page number from the address. Anything that is not a whole number of 1 or more means page 1. */
export function parsePage(text: string | null): number {
  return parseId(text) ?? 1;
}

/** An id from the address: a whole number of 1 or more, or null. */
export function parseId(text: string | null | undefined): number | null {
  if (!text || !/^[0-9]+$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id >= 1 ? id : null;
}
