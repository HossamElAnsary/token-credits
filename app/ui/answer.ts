// What happens to an outcome on its way from the token rules to the screen:
// its HTTP status, what the browser does when no answer comes, and the words.
// No token rule lives here: the rules in app/tokens/ have already decided.

import type { Tone } from "~/components/Message";
import { MAX_AMOUNT, MAX_NOTE, MIN_AMOUNT } from "~/tokens/checks";
import type { HoldOutcome } from "~/tokens/holds";
import type { Outcome } from "~/tokens/rules";

import { tokens } from "./format";

/** How long the browser waits for an answer before it says "No answer". */
export const ANSWER_WAIT_MS = 10_000;

export type NoAnswer = { status: "no_answer" };

/** The rate limiter turned the request away before the token rules saw it. */
export type Limited = { status: "limited" };

/** What the page gets back: the server's outcome, the rate limiter's "too many", or the browser's own "no answer came". */
export type Answer = Outcome | HoldOutcome | Limited | NoAnswer;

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
export function statusOf(outcome: Outcome | HoldOutcome): number {
  switch (outcome.status) {
    case "done":
      return 200;
    case "refused":
      return 409; // the request is fine, the balance is not
    case "closed":
      return 409; // the request is fine, the hold is no longer open
    case "busy":
      return 503; // nothing was written, the same request can be sent again
    case "invalid":
      if (outcome.reason === "user" || outcome.reason === "hold") return 404;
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
  hold: "There is no such hold. Nothing was written.",
  over: "A hold is settled for at most its amount. Nothing was written.",
};

/** What a grant, a spend, a hold, a settle or a release did. */
function done(
  answer: Extract<Answer, { status: "done" }>,
  userName: string,
): string {
  const amount = tokens(answer.amount);
  switch (answer.kind) {
    case "grant":
      return `Granted ${amount} to ${userName}. Balance ${tokens(answer.balanceAfter)}.`;
    case "spend":
      return `Spent ${amount} from ${userName}. Balance ${tokens(answer.balanceAfter)}.`;
    case "hold":
      return `Held ${amount} for ${userName}.`;
    case "release":
      return `Released the hold of ${amount} for ${userName}.`;
    case "settle": {
      const whole = tokens(answer.amount + answer.givenBack);
      const charged =
        answer.givenBack === 0
          ? `Charged the hold of ${whole} from ${userName}`
          : `Charged ${amount} of the hold of ${whole} from ${userName}, ${tokens(answer.givenBack)} given back`;
      return `${charged}. Balance ${tokens(answer.balanceAfter)}.`;
    }
  }
}

/** Why a spend or a hold was refused: what the user has, or has free, against what was asked. */
function refused(
  answer: Extract<Answer, { status: "refused" }>,
  userName: string,
): string {
  const isHold = "kind" in answer;
  const has =
    answer.held === 0
      ? `${userName} has ${tokens(answer.balance)}`
      : `${userName} has ${tokens(answer.balance - answer.held)} free tokens (${tokens(answer.held)} of ${tokens(answer.balance)} are held)`;
  return `${has} and the ${isHold ? "hold" : "spend"} asks for ${tokens(answer.amount)}. Nothing was ${isHold ? "held" : "taken"}.`;
}

/** The message a screen shows for an answer. The words are the design's. */
export function messageFor(
  answer: Answer,
  userName: string,
): { tone: Tone; tag: string; text: string } {
  switch (answer.status) {
    case "done":
      return { tone: "done", tag: "Done", text: done(answer, userName) };
    case "refused":
      return {
        tone: "refused",
        tag: "Refused",
        text: refused(answer, userName),
      };
    case "closed":
      return {
        tone: "refused",
        tag: "Refused",
        text: `This hold was already ${answer.state}. Nothing was done.`,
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
