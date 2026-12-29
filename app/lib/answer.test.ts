import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { isNoAnswer, messageFor, orNoAnswer, statusOf } from "./answer";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test("an answer in time is passed on", async () => {
  const answer = orNoAnswer(Promise.resolve({ status: "busy" }), 10_000);
  await expect(answer).resolves.toEqual({ status: "busy" });
});

test("no answer within the limit becomes no_answer", async () => {
  const never = new Promise<{ status: "busy" }>(() => {});
  const answer = orNoAnswer(never, 10_000);

  await vi.advanceTimersByTimeAsync(9_999);
  const early = await Promise.race([answer, Promise.resolve("still waiting")]);
  expect(early).toBe("still waiting");

  await vi.advanceTimersByTimeAsync(1);
  await expect(answer).resolves.toEqual({ status: "no_answer" });
});

test("a request that fails becomes no_answer, not an error", async () => {
  const answer = orNoAnswer(
    Promise.reject(new TypeError("Failed to fetch")),
    10_000,
  );
  await expect(answer).resolves.toEqual({ status: "no_answer" });
});

test("a late answer after the limit is ignored, and a late failure is not left unhandled", async () => {
  let fail: (reason: Error) => void = () => {};
  const late = new Promise<{ status: "busy" }>((_, reject) => {
    fail = reject;
  });
  const answer = orNoAnswer(late, 10_000);

  await vi.advanceTimersByTimeAsync(10_000);
  await expect(answer).resolves.toEqual({ status: "no_answer" });

  // Vitest fails the run on an unhandled rejection, so this line is the check.
  fail(new TypeError("Failed to fetch"));
  await vi.advanceTimersByTimeAsync(0);
  await expect(answer).resolves.toEqual({ status: "no_answer" });
});

test("every outcome has its HTTP status", () => {
  expect(
    statusOf({
      status: "done",
      kind: "spend",
      amount: 30,
      balanceAfter: 40,
      replayed: false,
    }),
  ).toBe(200);
  expect(
    statusOf({ status: "refused", balance: 20, held: 0, amount: 30 }),
  ).toBe(409);
  expect(statusOf({ status: "invalid", reason: "amount" })).toBe(400);
  expect(statusOf({ status: "invalid", reason: "key" })).toBe(400);
  expect(statusOf({ status: "invalid", reason: "note" })).toBe(400);
  expect(statusOf({ status: "invalid", reason: "key_reused" })).toBe(422);
  expect(statusOf({ status: "invalid", reason: "user" })).toBe(404);
  expect(statusOf({ status: "busy" })).toBe(503);
});

test("the message for each answer uses the design's words", () => {
  expect(
    messageFor(
      {
        status: "done",
        kind: "spend",
        amount: 30,
        balanceAfter: 40,
        replayed: false,
      },
      "Sara",
    ),
  ).toEqual({
    tone: "done",
    tag: "Done",
    text: "Spent 30 from Sara. Balance 40.",
  });
  expect(
    messageFor(
      {
        status: "done",
        kind: "grant",
        amount: 1_000_000,
        balanceAfter: 1_000_070,
        replayed: true,
      },
      "Sara",
    ),
  ).toEqual({
    tone: "done",
    tag: "Done",
    text: "Granted 1,000,000 to Sara. Balance 1,000,070.",
  });
  expect(
    messageFor({ status: "refused", balance: 20, held: 0, amount: 30 }, "Sara"),
  ).toEqual({
    tone: "refused",
    tag: "Refused",
    text: "Sara has 20 and the spend asks for 30. Nothing was taken.",
  });
  expect(messageFor({ status: "no_answer" }, "Sara")).toEqual({
    tone: "no_answer",
    tag: "No answer",
    text: "Nothing is lost. Trying again sends the same request.",
  });
  expect(messageFor({ status: "busy" }, "Sara")).toEqual({
    tone: "busy",
    tag: "Busy",
    text: "Nothing was written. Try again in a moment.",
  });
  expect(messageFor({ status: "invalid", reason: "amount" }, "Sara")).toEqual({
    tone: "refused",
    tag: "Refused",
    text: "Enter a whole number from 1 to 1,000,000.",
  });
});

test("a request made by hand gets a plain refusal", () => {
  const text = (reason: "key" | "key_reused" | "note" | "user") =>
    messageFor({ status: "invalid", reason }, "Sara").text;
  expect(text("key")).toBe(
    "The request carried no valid key. Nothing was written.",
  );
  expect(text("key_reused")).toBe(
    "This key was already used for another request. Nothing was written.",
  );
  expect(text("note")).toBe(
    "A note is at most 60 characters. Nothing was written.",
  );
  expect(text("user")).toBe("There is no such user. Nothing was written.");
});

test("only the browser's own 'no answer' counts as no answer", () => {
  expect(isNoAnswer({ status: "no_answer" })).toBe(true);
  // What the server can say, and what the framework passes when there was no action at all.
  expect(isNoAnswer({ status: "busy" })).toBe(false);
  expect(
    isNoAnswer({ status: "refused", balance: 20, held: 0, amount: 30 }),
  ).toBe(false);
  expect(isNoAnswer(undefined)).toBe(false);
  expect(isNoAnswer(null)).toBe(false);
  expect(isNoAnswer("no_answer")).toBe(false);
});

test("too many requests from one address: nothing was written, try again in a minute", () => {
  expect(messageFor({ status: "limited" }, "Sara")).toEqual({
    tone: "busy",
    tag: "Too many",
    text: "Too many requests from this address. Nothing was written. Try again in a minute.",
  });
});

// Holds: the same three things for hold, settle and release.

test("the answers about holds have their statuses", () => {
  expect(
    statusOf({
      status: "done",
      kind: "hold",
      holdId: 1,
      amount: 60,
      replayed: false,
    }),
  ).toBe(200);
  expect(
    statusOf({
      status: "refused",
      kind: "hold",
      balance: 100,
      held: 60,
      amount: 41,
    }),
  ).toBe(409);
  // Someone else settled or released it first: the request is fine, the hold is not.
  expect(statusOf({ status: "closed", state: "settled" })).toBe(409);
  expect(statusOf({ status: "invalid", reason: "hold" })).toBe(404);
  expect(statusOf({ status: "invalid", reason: "over" })).toBe(400);
});

test("a hold, a settle and a release that were done say what they did", () => {
  const text = (answer: Parameters<typeof messageFor>[0]) =>
    messageFor(answer, "Sara");
  const done = { status: "done", holdId: 1, replayed: false } as const;

  expect(text({ ...done, kind: "hold", amount: 60 })).toEqual({
    tone: "done",
    tag: "Done",
    text: "Held 60 for Sara.",
  });
  expect(
    text({
      ...done,
      kind: "settle",
      amount: 45,
      givenBack: 15,
      balanceAfter: 55,
    }).text,
  ).toBe("Charged 45 of the hold of 60 from Sara, 15 given back. Balance 55.");
  expect(
    text({
      ...done,
      kind: "settle",
      amount: 1_000,
      givenBack: 0,
      balanceAfter: 40,
    }).text,
  ).toBe("Charged the hold of 1,000 from Sara. Balance 40.");
  expect(text({ ...done, kind: "release", amount: 60 }).text).toBe(
    "Released the hold of 60 for Sara.",
  );
});

test("a refusal says how many tokens are free when some are held", () => {
  const refused = { status: "refused", balance: 100, amount: 41 } as const;

  expect(messageFor({ ...refused, held: 60 }, "Sara").text).toBe(
    "Sara has 40 free tokens (60 of 100 are held) and the spend asks for 41. Nothing was taken.",
  );
  expect(messageFor({ ...refused, held: 60, kind: "hold" }, "Sara")).toEqual({
    tone: "refused",
    tag: "Refused",
    text: "Sara has 40 free tokens (60 of 100 are held) and the hold asks for 41. Nothing was held.",
  });
  expect(
    messageFor({ ...refused, held: 0, kind: "hold", amount: 150 }, "Sara").text,
  ).toBe("Sara has 100 and the hold asks for 150. Nothing was held.");
});

test("a hold that someone else closed first, and a request about holds made by hand", () => {
  expect(messageFor({ status: "closed", state: "settled" }, "Sara")).toEqual({
    tone: "refused",
    tag: "Refused",
    text: "This hold was already settled. Nothing was done.",
  });
  expect(messageFor({ status: "closed", state: "released" }, "Sara").text).toBe(
    "This hold was already released. Nothing was done.",
  );
  expect(messageFor({ status: "invalid", reason: "hold" }, "Sara").text).toBe(
    "There is no such hold. Nothing was written.",
  );
  expect(messageFor({ status: "invalid", reason: "over" }, "Sara").text).toBe(
    "A hold is settled for at most its amount. Nothing was written.",
  );
});
