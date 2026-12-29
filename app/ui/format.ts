// How a number of tokens is written on a screen.

import type { Kind } from "~/database/types";

/** 1000000 becomes "1,000,000". The locale is fixed so the server and the browser write the same text. */
export function tokens(amount: number): string {
  return amount.toLocaleString("en-US");
}

/** "+100" for a grant, "−30" for a spend. The minus is the real minus sign (U+2212), not a hyphen. */
export function signed(kind: Kind, amount: number): string {
  return (kind === "grant" ? "+" : "\u2212") + tokens(amount);
}
