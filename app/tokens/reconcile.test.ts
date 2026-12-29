import { beforeEach, expect, test } from "vitest";

import { type Db, open } from "~/database/open";
import { checkBalances } from "./reconcile";
import { grant } from "./rules";
import { seedIfEmpty, seedUsers } from "~/database/seed";

// The token rules write a line and its balance together, so the two cannot
// disagree through them. These tests therefore damage the data by hand, the
// way a fault or an edit of the file would: a check that was never seen to
// fail proves nothing.

const SARA = 1;
const OMAR = 2;
const LINA = 3;

let db: Db;
beforeEach(() => {
  db = open(":memory:");
});

function writeLineByHand(
  userId: number,
  kind: "grant" | "spend",
  amount: number,
  balanceAfter: number,
  key: string,
) {
  db.prepare(
    `INSERT INTO transactions (user_id, kind, amount, balance_after, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, '2026-12-28T12:00:00.000Z')`,
  ).run(userId, kind, amount, balanceAfter, key);
}

test("the seeded data matches: five users, seven lines, no difference", () => {
  seedIfEmpty(db);

  expect(checkBalances(db)).toEqual({ users: 5, lines: 7, mismatches: [] });
});

test("users with no lines and no tokens match", () => {
  seedUsers(db);

  expect(checkBalances(db)).toEqual({ users: 5, lines: 0, mismatches: [] });
});

test("a kept balance changed by hand is found: the user and both numbers", () => {
  seedIfEmpty(db);
  db.prepare("UPDATE users SET balance = 45 WHERE id = ?").run(OMAR);

  expect(checkBalances(db).mismatches).toEqual([
    {
      userId: OMAR,
      userName: "Omar",
      kept: 45,
      fromHistory: 40,
      firstBadLine: null,
    },
  ]);
});

test("a wrong line written by hand is found, and it is named as the first line that does not follow", () => {
  seedIfEmpty(db);
  // Sara has 70 after two lines. A spend of 30 must leave 40; this line says 70.
  writeLineByHand(SARA, "spend", 30, 70, "by-hand-0001");

  expect(checkBalances(db).mismatches).toEqual([
    {
      userId: SARA,
      userName: "Sara",
      kept: 70,
      fromHistory: 40,
      firstBadLine: { position: 3, found: 70, expected: 40 },
    },
  ]);
});

test("a line that does not follow is found even when the totals agree", () => {
  seedUsers(db);
  // Lina: +50 then −50 adds up to her kept balance of 0, but the first line
  // claims a balance of 60.
  writeLineByHand(LINA, "grant", 50, 60, "by-hand-0001");
  writeLineByHand(LINA, "spend", 50, 0, "by-hand-0002");

  expect(checkBalances(db).mismatches).toEqual([
    {
      userId: LINA,
      userName: "Lina",
      kept: 0,
      fromHistory: 0,
      firstBadLine: { position: 1, found: 60, expected: 50 },
    },
  ]);
});

test("every line is read, not one page of them", () => {
  seedUsers(db);
  for (let i = 1; i <= 25; i++) {
    grant(db, {
      userId: SARA,
      amount: 2,
      key: `many-lines-${String(i).padStart(4, "0")}`,
      note: null,
    });
  }

  expect(checkBalances(db)).toEqual({ users: 5, lines: 25, mismatches: [] });
});

test("the check changes nothing, also when it finds a difference", () => {
  seedIfEmpty(db);
  db.prepare("UPDATE users SET balance = 45 WHERE id = ?").run(OMAR);

  checkBalances(db);

  const { balance } = db
    .prepare("SELECT balance FROM users WHERE id = ?")
    .get(OMAR) as { balance: number };
  expect(balance).toBe(45);
});
