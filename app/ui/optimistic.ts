// Optimistic UI: the balance the page expects while a grant or a spend is on
// its way. It is a guess for the eye only. The server decides with the balance
// it reads at that moment, and its number replaces this one.

import { parseAmount } from "~/tokens/checks";
import type { Kind } from "~/database/types";

import type { Answer } from "./answer";

/** The balance after a grant or a spend, or null when the spend asks for more than there is. */
export function balanceAfter(
  balance: number,
  kind: Kind,
  amount: number,
): number | null {
  const after = kind === "grant" ? balance + amount : balance - amount;
  return after < 0 ? null : after;
}

/** What the page knows about its one request: the three values of a fetcher. */
type Flight = {
  state: "idle" | "submitting" | "loading";
  /** The form that was sent; the framework keeps it until the page has read again. */
  sent: FormData | undefined;
  /** The last answer on hand. While "submitting" it is still the one of the request before. */
  answer: Answer | undefined;
};

/**
 * The balance to show while waiting, or null to show the kept one.
 *
 * - On its way ("submitting"): the kept balance with the request applied.
 * - Answered "done", the page reading again ("loading"): still that number, so
 *   the old balance does not come back for a moment before the new one lands.
 * - Any other answer (refused, busy, not valid, no answer): null at once.
 *   That is the rollback.
 */
export function expectedBalance(
  balance: number,
  { state, sent, answer }: Flight,
): number | null {
  if (state === "idle" || !sent) return null;
  if (state === "loading" && answer?.status !== "done") return null;

  const kind = sent.get("kind");
  const amount = parseAmount(String(sent.get("amount")));
  if ((kind !== "grant" && kind !== "spend") || amount === null) return null;

  return balanceAfter(balance, kind, amount);
}
