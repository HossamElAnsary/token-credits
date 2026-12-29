import { beforeEach, expect, test } from "vitest";

import { runRequest } from "./requests.server";
import { type Db, open } from "~/database/open";
import { seedUsers } from "~/database/seed";

const SARA = 1;
let db: Db;

beforeEach(() => {
  db = open(":memory:");
  seedUsers(db);
});

/** A form as the page sends it. */
function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

test("each kind of request reaches its own token rule", () => {
  const sent = (fields: Record<string, string>) =>
    runRequest(db, SARA, form(fields));

  expect(
    sent({
      kind: "grant",
      amount: "100",
      note: " Welcome ",
      key: "key-00000001",
    }),
  ).toMatchObject({ status: "done", kind: "grant", balanceAfter: 100 });
  expect(
    sent({ kind: "spend", amount: "10", note: "", key: "key-00000002" }),
  ).toMatchObject({ status: "done", kind: "spend", balanceAfter: 90 });
  expect(
    sent({ kind: "hold", amount: "60", note: "Batch", key: "key-00000003" }),
  ).toMatchObject({ status: "done", kind: "hold", holdId: 1 });
  expect(
    sent({ kind: "settle", hold: "1", amount: "45", key: "key-00000004" }),
  ).toMatchObject({ status: "done", kind: "settle", balanceAfter: 45 });
  sent({ kind: "hold", amount: "20", note: "", key: "key-00000005" });
  expect(
    sent({ kind: "release", hold: "2", key: "key-00000006" }),
  ).toMatchObject({ status: "done", kind: "release", amount: 20 });
});

test("what is missing or not a number is left to the rules to refuse", () => {
  expect(
    runRequest(
      db,
      SARA,
      form({ kind: "spend", amount: "ten", key: "key-00000001" }),
    ),
  ).toEqual({ status: "invalid", reason: "amount" });
  expect(runRequest(db, SARA, form({ kind: "spend", amount: "10" }))).toEqual({
    status: "invalid",
    reason: "key",
  });
  expect(
    runRequest(
      db,
      SARA,
      form({ kind: "release", hold: "x", key: "key-00000001" }),
    ),
  ).toEqual({ status: "invalid", reason: "hold" });
  expect(
    runRequest(
      db,
      null,
      form({ kind: "hold", amount: "1", key: "key-00000001" }),
    ),
  ).toEqual({ status: "invalid", reason: "user" });
});

test("a form that names no kind of request gets no answer from the rules", () => {
  expect(
    runRequest(db, SARA, form({ kind: "refund", amount: "1" })),
  ).toBeNull();
  expect(runRequest(db, SARA, form({}))).toBeNull();
});
