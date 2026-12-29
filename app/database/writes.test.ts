import { beforeEach, expect, test } from "vitest";

import { grant } from "~/tokens/rules";

import { type Db, open } from "./open";
import { seedUsers } from "./seed";
import {
  balanceOf,
  closeHold,
  findHold,
  heldOf,
  placeHold,
  writeLine,
} from "./writes";

const SARA = 1;
const OMAR = 2;
const NOW = new Date("2026-12-29T12:00:00.000Z");

let db: Db;

beforeEach(() => {
  db = open(":memory:");
  seedUsers(db);
});

/** Sara gets 70 tokens through the rules, so a hold of 50 fits. */
function give70() {
  grant(db, { userId: SARA, amount: 70, key: "key-00000001", note: null });
}

test("balanceOf gives a user's balance, and null when there is no such user", () => {
  expect(balanceOf(db, SARA)).toBe(0);
  give70();
  expect(balanceOf(db, SARA)).toBe(70);
  expect(balanceOf(db, 999)).toBeNull();
});

test("placeHold adds an open hold; findHold reads it for its own user only", () => {
  give70();
  const id = placeHold(db, {
    userId: SARA,
    amount: 50,
    key: "key-00000002",
    note: "Render",
    now: NOW,
  });

  expect(findHold(db, SARA, id)).toEqual({
    amount: 50,
    state: "open",
    note: "Render",
  });
  expect(findHold(db, OMAR, id)).toBeNull();
  expect(findHold(db, SARA, id + 1)).toBeNull();
  expect(heldOf(db, SARA)).toBe(50);
});

test("closeHold sets the state, the closing key and the time", () => {
  give70();
  const id = placeHold(db, {
    userId: SARA,
    amount: 50,
    key: "key-00000002",
    note: null,
    now: NOW,
  });

  closeHold(db, id, "released", "key-00000003", NOW);

  expect(findHold(db, SARA, id)?.state).toBe("released");
  expect(
    db
      .prepare(
        "SELECT closing_key AS key, closed_at AS at FROM holds WHERE id = ?",
      )
      .get(id),
  ).toEqual({ key: "key-00000003", at: "2026-12-29T12:00:00.000Z" });
  expect(heldOf(db, SARA)).toBe(0);
});

test("writeLine refuses to run outside a write transaction", () => {
  const line = {
    userId: SARA,
    kind: "grant" as const,
    amount: 10,
    balance: 0,
    key: "key-00000004",
    note: null,
    now: NOW,
  };

  expect(() => writeLine(db, line)).toThrow(/inside one write/);
  expect(balanceOf(db, SARA)).toBe(0);
  expect(
    db.prepare("SELECT count(*) AS lines FROM transactions").get(),
  ).toEqual({ lines: 0 });
});
