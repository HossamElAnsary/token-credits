// What happens to an outcome on its way from the token rules to the screen:
// its HTTP status, what the browser does when no answer comes, and the words.
// No token rule lives here: grant() and spend() have already decided.

import type { Tone } from "~/components/Message";
import { MAX_AMOUNT, MAX_NOTE, MIN_AMOUNT } from "~/tokens/checks";
import type { Outcome } from "~/tokens/rules";

import { tokens } from "./format";

/** How long the browser waits for an answer before it says "No answer". */
export const ANSWER_WAIT_MS = 10_000;

export type NoAnswer = { status: "no_answer" };

/** The rate limiter turned the request away before the token rules saw it. */
export type Limited = { status: "limited" };

/** What the page gets back: the server's outcome, the rate limiter's "too many", or the browser's own "no answer came". */
export type Answer = Outcome | Limited | NoAnswer;

/** True only for the browser's own "no answer came", whatever else is handed in. */
export function isNoAnswer(value: unknown): value is NoAnswer {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    value.status === "no_answer"
  );
}

/** The HTTP status that says the same thing as the outcome, for a client that is not this page. */
export function statusOf(outcome: Outcome): number {
  switch (outcome.status) {
    case "done":
      return 200;
    case "refused":
      return 409; // the request is fine, the balance is not
    case "busy":
      return 503; // nothing was written, the same request can be sent again
    case "invalid":
      if (outcome.reason === "user") return 404;
      if (outcome.reason === "key_reused") return 422;
      return 400;
  }
}

/**
 * Waits for the answer, but only so long. A request that fails (the network
 * dropped) and a request that takes longer than `ms` both become "no answer":
 * in both cases the browser does not know whether the server did the work.
 * It never rejects.
 */
export function orNoAnswer<T>(
  answer: Promise<T>,
  ms: number,
): Promise<T | NoAnswer> {
  return new Promise((resolve) => {
    const limit = setTimeout(() => resolve({ status: "no_answer" }), ms);
    answer.then(
      (value) => {
        clearTimeout(limit);
        resolve(value);
      },
      () => {
        clearTimeout(limit);
        resolve({ status: "no_answer" });
      },
    );
  });
}

/** The red line under an amount field, and the server's words for the same mistake. */
export const AMOUNT_HINT = `Enter a whole number from ${tokens(MIN_AMOUNT)} to ${tokens(MAX_AMOUNT)}.`;

// Only a request made by hand can get these: the page checks the amount
// itself, makes the key itself, and its fields do not take a longer note.
const MADE_BY_HAND = {
  amount: AMOUNT_HINT,
  key: "The request carried no valid key. Nothing was written.",
  key_reused:
    "This key was already used for another request. Nothing was written.",
  note: `A note is at most ${MAX_NOTE} characters. Nothing was written.`,
  user: "There is no such user. Nothing was written.",
};

/** The message a screen shows for an answer. The words are the design's. */
export function messageFor(
  answer: Answer,
  userName: string,
): { tone: Tone; tag: string; text: string } {
  switch (answer.status) {
    case "done": {
      const did =
        answer.kind === "spend"
          ? `Spent ${tokens(answer.amount)} from ${userName}`
          : `Granted ${tokens(answer.amount)} to ${userName}`;
      return {
        tone: "done",
        tag: "Done",
        text: `${did}. Balance ${tokens(answer.balanceAfter)}.`,
      };
    }
    case "refused":
      return {
        tone: "refused",
        tag: "Refused",
        text: `${userName} has ${tokens(answer.balance)} and the spend asks for ${tokens(answer.amount)}. Nothing was taken.`,
      };
    case "no_answer":
      return {
        tone: "no_answer",
        tag: "No answer",
        text: "Nothing is lost. Trying again sends the same request.",
      };
    case "busy":
      return {
        tone: "busy",
        tag: "Busy",
        text: "Nothing was written. Try again in a moment.",
      };
    case "limited":
      return {
        tone: "busy",
        tag: "Too many",
        text: "Too many requests from this address. Nothing was written. Try again in a minute.",
      };
    case "invalid":
      return {
        tone: "refused",
        tag: "Refused",
        text: MADE_BY_HAND[answer.reason],
      };
  }
}
