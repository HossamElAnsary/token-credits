import { expect, test } from "vitest";

import type { Answer } from "./answer";
import { balanceAfter, expectedBalance } from "./optimistic";

function sent(kind: string, amount: string) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("amount", amount);
  return form;
}

const DONE: Answer = {
  status: "done",
  kind: "spend",
  amount: 30,
  balanceAfter: 40,
  replayed: false,
};
const REFUSED: Answer = { status: "refused", balance: 5, held: 0, amount: 30 };

test("a grant adds and a spend takes away", () => {
  expect(balanceAfter(70, "grant", 30)).toBe(100);
  expect(balanceAfter(70, "spend", 30)).toBe(40);
  expect(balanceAfter(70, "spend", 70)).toBe(0);
});

test("a spend of more than the balance has no balance after", () => {
  expect(balanceAfter(70, "spend", 71)).toBeNull();
});

test("while the request is on its way, the page expects the new balance", () => {
  const flight = { state: "submitting", answer: undefined } as const;

  expect(expectedBalance(70, { ...flight, sent: sent("spend", "30") })).toBe(
    40,
  );
  expect(expectedBalance(70, { ...flight, sent: sent("grant", "30") })).toBe(
    100,
  );
});

test("nothing is expected when nothing is on its way", () => {
  expect(
    expectedBalance(70, {
      state: "idle",
      sent: sent("spend", "30"),
      answer: DONE,
    }),
  ).toBeNull();
  expect(
    expectedBalance(70, {
      state: "submitting",
      sent: undefined,
      answer: undefined,
    }),
  ).toBeNull();
});

test("a spend the page can see is too large shows no number below zero", () => {
  expect(
    expectedBalance(70, {
      state: "submitting",
      sent: sent("spend", "500"),
      answer: undefined,
    }),
  ).toBeNull();
});

test("after 'done' the expected balance stays until the page has read again", () => {
  expect(
    expectedBalance(70, {
      state: "loading",
      sent: sent("spend", "30"),
      answer: DONE,
    }),
  ).toBe(40);
});

test("any other answer takes the expected balance back at once", () => {
  const others: Answer[] = [
    REFUSED,
    { status: "busy" },
    { status: "invalid", reason: "amount" },
    { status: "no_answer" },
  ];

  for (const answer of others) {
    expect(
      expectedBalance(70, {
        state: "loading",
        sent: sent("spend", "30"),
        answer,
      }),
    ).toBeNull();
  }
});

test("the answer of the request before does not stop the next expectation", () => {
  // While a new request is on its way, the answer on hand is still the old one.
  expect(
    expectedBalance(70, {
      state: "submitting",
      sent: sent("spend", "30"),
      answer: REFUSED,
    }),
  ).toBe(40);
});

test("a request that is not a grant or a spend of a whole amount expects nothing", () => {
  const flight = { state: "submitting", answer: undefined } as const;

  expect(
    expectedBalance(70, { ...flight, sent: sent("gift", "30") }),
  ).toBeNull();
  expect(
    expectedBalance(70, { ...flight, sent: sent("spend", "2.5") }),
  ).toBeNull();
});
