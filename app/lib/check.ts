// The words for the result of the reconciliation check.

import type { Tone } from "~/components/Message";
import type { Check, Mismatch } from "~/tokens/reconcile";

import { tokens } from "./format";

function describe(mismatch: Mismatch): string {
  const { userName, kept, fromHistory, firstBadLine: bad } = mismatch;
  const totals = `${userName}: the kept balance is ${tokens(kept)}, the history adds up to ${tokens(fromHistory)}`;
  if (!bad) return `${totals}.`;

  const line = `line ${tokens(bad.position)} of the history says the balance after is ${tokens(bad.found)}`;
  const before = `the lines before it give ${tokens(bad.expected)}`;
  // Two wrong lines can cancel out: then the totals agree and only the line
  // shows it, and "is 70, adds up to 70" would read as no difference at all.
  if (kept === fromHistory) {
    return `${userName}: the kept balance and the history both give ${tokens(kept)}, but ${line}; ${before}.`;
  }
  return `${totals}; ${line}, ${before}.`;
}

/** "All 5 balances match their history. 7 lines checked." or who does not match, and by how much. */
export function messageForCheck(check: Check): {
  tone: Tone;
  tag: string;
  text: string;
} {
  const wrong = check.mismatches.length;
  if (wrong === 0) {
    const lines = check.lines === 1 ? "1 line" : `${tokens(check.lines)} lines`;
    return {
      tone: "done",
      tag: "Match",
      text: `All ${tokens(check.users)} balances match their history. ${lines} checked.`,
    };
  }

  const count =
    wrong === 1
      ? `1 of ${tokens(check.users)} balances does not match`
      : `${tokens(wrong)} of ${tokens(check.users)} balances do not match`;
  return {
    tone: "refused",
    tag: "No match",
    text: `${count}. ${check.mismatches.map(describe).join(" ")} Nothing was repaired.`,
  };
}
