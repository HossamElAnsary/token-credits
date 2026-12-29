// From the form a page sends to the token rule it names. Nothing is decided
// here: what is missing or not a number is handed on as it is, and the rules
// refuse it.

import { cleanNote, parseAmount } from "~/tokens/checks";
import type { Db } from "~/database/open";
import { hold, release, settle } from "~/tokens/holds";
import { parseId } from "~/database/reads";
import { grant, spend } from "~/tokens/rules";
import type { HoldOutcome, Outcome } from "~/tokens/types";

/**
 * Runs the one request a form carries: a grant, a spend, a hold, or the settle
 * or release of a hold. Null when the form names none of them.
 */
export function runRequest(
  db: Db,
  userId: number | null,
  form: FormData,
): Outcome | HoldOutcome | null {
  const kind = form.get("kind");
  if (
    kind !== "grant" &&
    kind !== "spend" &&
    kind !== "hold" &&
    kind !== "settle" &&
    kind !== "release"
  ) {
    return null;
  }
  if (userId === null) return { status: "invalid", reason: "user" };

  const sentKey = form.get("key");
  const key = typeof sentKey === "string" ? sentKey : null;
  // Not a whole number: NaN, which the rules refuse as a bad amount.
  const amount = parseAmount(String(form.get("amount"))) ?? NaN;

  if (kind === "settle" || kind === "release") {
    const sentHold = form.get("hold");
    const holdId = parseId(typeof sentHold === "string" ? sentHold : null);
    if (holdId === null) return { status: "invalid", reason: "hold" };
    return kind === "settle"
      ? settle(db, { userId, holdId, amount, key })
      : release(db, { userId, holdId, key });
  }

  const request = { userId, amount, key, note: cleanNote(form.get("note")) };
  if (kind === "hold") return hold(db, request);
  return (kind === "grant" ? grant : spend)(db, request);
}
