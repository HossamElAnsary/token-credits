import { expect, test } from "vitest";

import { messageForCheck } from "./check";

const OMAR = {
  userId: 2,
  userName: "Omar",
  kept: 45,
  fromHistory: 40,
  firstBadLine: null,
};

test("a match says how much was checked", () => {
  expect(messageForCheck({ users: 5, lines: 7, mismatches: [] })).toEqual({
    tone: "done",
    tag: "Match",
    text: "All 5 balances match their history. 7 lines checked.",
  });
  expect(messageForCheck({ users: 5, lines: 1, mismatches: [] }).text).toBe(
    "All 5 balances match their history. 1 line checked.",
  );
  expect(
    messageForCheck({ users: 5, lines: 12_345, mismatches: [] }).text,
  ).toBe("All 5 balances match their history. 12,345 lines checked.");
});

test("a difference names the user and both numbers, and says nothing was repaired", () => {
  expect(messageForCheck({ users: 5, lines: 7, mismatches: [OMAR] })).toEqual({
    tone: "refused",
    tag: "No match",
    text: "1 of 5 balances does not match. Omar: the kept balance is 45, the history adds up to 40. Nothing was repaired.",
  });
});

test("the first line that does not follow is named", () => {
  const sara = {
    userId: 1,
    userName: "Sara",
    kept: 70,
    fromHistory: 40,
    firstBadLine: { position: 3, found: 70, expected: 40 },
  };

  expect(
    messageForCheck({ users: 5, lines: 8, mismatches: [sara, OMAR] }).text,
  ).toBe(
    "2 of 5 balances do not match. " +
      "Sara: the kept balance is 70, the history adds up to 40; line 3 of the history says the balance after is 70, the lines before it give 40. " +
      "Omar: the kept balance is 45, the history adds up to 40. " +
      "Nothing was repaired.",
  );
});

test("when the totals agree and only a line is wrong, the words say so", () => {
  const sara = {
    userId: 1,
    userName: "Sara",
    kept: 70,
    fromHistory: 70,
    firstBadLine: { position: 2, found: 75, expected: 70 },
  };

  expect(messageForCheck({ users: 5, lines: 7, mismatches: [sara] }).text).toBe(
    "1 of 5 balances does not match. " +
      "Sara: the kept balance and the history both give 70, but line 2 of the history says the balance after is 75; the lines before it give 70. " +
      "Nothing was repaired.",
  );
});
