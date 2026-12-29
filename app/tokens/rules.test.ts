import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";

import { type Db, open } from "~/database/open";
import { grant, spend, writeLine } from "./rules";
import { seedUsers } from "~/database/seed";

const SARA = 1;
const OMAR = 2;

// One key per intent. A real key is made by the browser; these are fixed so a test reads easily.
const K1 = "key-000000K1";
const K2 = "key-000000K2";
const K3 = "key-000000K3";

let db: Db;

beforeEach(() => {
  db = open(":memory:");
  seedUsers(db);
});

/** What the database holds for one user, read directly: the kept balance and the history lines, oldest first. */
function stateOf(userId: number) {
  const { balance } = db
    .prepare("SELECT balance FROM users WHERE id = ?")
    .get(userId) as { balance: number };
  const lines = db
    .prepare(
      "SELECT kind, amount, balance_after, note FROM transactions WHERE user_id = ? ORDER BY id",
    )
    .all(userId);
  return { balance, lines };
}

describe("grant and spend", () => {
  test("a grant raises the balance and adds one line that holds the balance after it", () => {
    const answer = grant(db, {
      userId: SARA,
      amount: 100,
      key: K1,
      note: "Welcome bonus",
    });

    expect(answer).toEqual({
      status: "done",
      kind: "grant",
      amount: 100,
      balanceAfter: 100,
      replayed: false,
    });
    expect(stateOf(SARA)).toEqual({
      balance: 100,
      lines: [
        {
          kind: "grant",
          amount: 100,
          balance_after: 100,
          note: "Welcome bonus",
        },
      ],
    });
  });

  test("a spend lowers the balance and adds one line", () => {
    grant(db, { userId: SARA, amount: 100, key: K1, note: null });

    const answer = spend(db, {
      userId: SARA,
      amount: 30,
      key: K2,
      note: "Image generation",
    });

    expect(answer).toEqual({
      status: "done",
      kind: "spend",
      amount: 30,
      balanceAfter: 70,
      replayed: false,
    });
    expect(stateOf(SARA)).toEqual({
      balance: 70,
      lines: [
        { kind: "grant", amount: 100, balance_after: 100, note: null },
        {
          kind: "spend",
          amount: 30,
          balance_after: 70,
          note: "Image generation",
        },
      ],
    });
  });

  test("a line carries the time the server gave it", () => {
    grant(
      db,
      { userId: SARA, amount: 100, key: K1, note: null },
      new Date("2026-12-28T10:02:00.000Z"),
    );

    const line = db.prepare("SELECT created_at FROM transactions").get();

    expect(line).toEqual({ created_at: "2026-12-28T10:02:00.000Z" });
  });
});

describe("rule one: a user can never spend more than they have", () => {
  test("one token more than the balance is refused and leaves no line", () => {
    grant(db, { userId: SARA, amount: 70, key: K1, note: null });

    const answer = spend(db, { userId: SARA, amount: 71, key: K2, note: null });

    expect(answer).toEqual({
      status: "refused",
      balance: 70,
      held: 0,
      amount: 71,
    });
    expect(stateOf(SARA).balance).toBe(70);
    expect(stateOf(SARA).lines).toHaveLength(1);
  });

  test("the whole balance can be spent, down to zero", () => {
    grant(db, { userId: SARA, amount: 70, key: K1, note: null });

    const answer = spend(db, { userId: SARA, amount: 70, key: K2, note: null });

    expect(answer).toMatchObject({ status: "done", balanceAfter: 0 });
    expect(stateOf(SARA).balance).toBe(0);
  });

  test("a user with no tokens cannot spend", () => {
    const answer = spend(db, { userId: SARA, amount: 1, key: K1, note: null });

    expect(answer).toEqual({
      status: "refused",
      balance: 0,
      held: 0,
      amount: 1,
    });
    expect(stateOf(SARA).lines).toHaveLength(0);
  });
});

describe("rule two: the same spend is never charged twice", () => {
  test("the same spend sent twice is charged once (a double click)", () => {
    grant(db, { userId: SARA, amount: 100, key: K1, note: null });

    const first = spend(db, { userId: SARA, amount: 30, key: K2, note: null });
    const second = spend(db, { userId: SARA, amount: 30, key: K2, note: null });

    expect(first).toEqual({
      status: "done",
      kind: "spend",
      amount: 30,
      balanceAfter: 70,
      replayed: false,
    });
    expect(second).toEqual({
      status: "done",
      kind: "spend",
      amount: 30,
      balanceAfter: 70,
      replayed: true,
    });
    expect(stateOf(SARA).balance).toBe(70);
    expect(stateOf(SARA).lines).toHaveLength(2);
  });

  test("a lost answer: the same key again gets the first answer, even after the balance has changed", () => {
    grant(db, { userId: SARA, amount: 100, key: K1, note: null });
    spend(db, { userId: SARA, amount: 30, key: K2, note: null }); // charged; say its answer never arrived
    grant(db, { userId: SARA, amount: 50, key: K3, note: null }); // meanwhile the balance moved to 120

    const again = spend(db, { userId: SARA, amount: 30, key: K2, note: null });

    expect(again).toEqual({
      status: "done",
      kind: "spend",
      amount: 30,
      balanceAfter: 70,
      replayed: true,
    });
    expect(stateOf(SARA).balance).toBe(120);
    expect(stateOf(SARA).lines).toHaveLength(3);
  });

  test("the same grant sent twice is given once", () => {
    const first = grant(db, { userId: SARA, amount: 100, key: K1, note: null });
    const second = grant(db, {
      userId: SARA,
      amount: 100,
      key: K1,
      note: null,
    });

    expect(first).toMatchObject({
      status: "done",
      balanceAfter: 100,
      replayed: false,
    });
    expect(second).toMatchObject({
      status: "done",
      balanceAfter: 100,
      replayed: true,
    });
    expect(stateOf(SARA).balance).toBe(100);
    expect(stateOf(SARA).lines).toHaveLength(1);
  });

  test("a refusal is not kept: after a grant the same key is charged, once", () => {
    grant(db, { userId: SARA, amount: 70, key: K1, note: null });

    const refused = spend(db, {
      userId: SARA,
      amount: 80,
      key: K2,
      note: null,
    });
    grant(db, { userId: SARA, amount: 50, key: K3, note: null });
    const charged = spend(db, {
      userId: SARA,
      amount: 80,
      key: K2,
      note: null,
    });
    const third = spend(db, { userId: SARA, amount: 80, key: K2, note: null });

    expect(refused).toEqual({
      status: "refused",
      balance: 70,
      held: 0,
      amount: 80,
    });
    expect(charged).toEqual({
      status: "done",
      kind: "spend",
      amount: 80,
      balanceAfter: 40,
      replayed: false,
    });
    expect(third).toEqual({
      status: "done",
      kind: "spend",
      amount: 80,
      balanceAfter: 40,
      replayed: true,
    });
    expect(stateOf(SARA).balance).toBe(40);
  });

  test("a key belongs to one user: the same key for Sara and for Omar are two transactions", () => {
    const sara = grant(db, { userId: SARA, amount: 100, key: K1, note: null });
    const omar = grant(db, { userId: OMAR, amount: 40, key: K1, note: null });

    expect(sara).toMatchObject({
      status: "done",
      balanceAfter: 100,
      replayed: false,
    });
    expect(omar).toMatchObject({
      status: "done",
      balanceAfter: 40,
      replayed: false,
    });
  });
});

describe("a request that is not well made is refused, and nothing is written", () => {
  test("a key that comes back with another amount or another kind: the first line stays", () => {
    grant(db, { userId: SARA, amount: 100, key: K1, note: null });
    spend(db, { userId: SARA, amount: 30, key: K2, note: null });

    const otherAmount = spend(db, {
      userId: SARA,
      amount: 31,
      key: K2,
      note: null,
    });
    const otherKind = grant(db, {
      userId: SARA,
      amount: 30,
      key: K2,
      note: null,
    });

    expect(otherAmount).toEqual({ status: "invalid", reason: "key_reused" });
    expect(otherKind).toEqual({ status: "invalid", reason: "key_reused" });
    expect(stateOf(SARA).balance).toBe(70);
    expect(stateOf(SARA).lines).toHaveLength(2);
  });

  test("no key, or a malformed one", () => {
    const noKey = grant(db, {
      userId: SARA,
      amount: 100,
      key: null,
      note: null,
    });
    const badKey = grant(db, {
      userId: SARA,
      amount: 100,
      key: "short",
      note: null,
    });

    expect(noKey).toEqual({ status: "invalid", reason: "key" });
    expect(badKey).toEqual({ status: "invalid", reason: "key" });
    expect(stateOf(SARA).lines).toHaveLength(0);
  });

  test.each([0, -1, 2.5, Number.NaN, 1_000_001])(
    "an amount of %d",
    (amount) => {
      const answer = grant(db, { userId: SARA, amount, key: K1, note: null });

      expect(answer).toEqual({ status: "invalid", reason: "amount" });
      expect(stateOf(SARA).lines).toHaveLength(0);
    },
  );

  test("the smallest and the largest amount are accepted", () => {
    expect(
      grant(db, { userId: SARA, amount: 1, key: K1, note: null }),
    ).toMatchObject({ status: "done" });
    expect(
      grant(db, { userId: SARA, amount: 1_000_000, key: K2, note: null }),
    ).toMatchObject({
      status: "done",
      balanceAfter: 1_000_001,
    });
  });

  test("a note longer than 60 characters", () => {
    const answer = grant(db, {
      userId: SARA,
      amount: 100,
      key: K1,
      note: "x".repeat(61),
    });

    expect(answer).toEqual({ status: "invalid", reason: "note" });
    expect(
      grant(db, { userId: SARA, amount: 100, key: K1, note: "x".repeat(60) }),
    ).toMatchObject({ status: "done" });
  });

  test("a user that does not exist", () => {
    const answer = grant(db, { userId: 99, amount: 100, key: K1, note: null });

    expect(answer).toEqual({ status: "invalid", reason: "user" });
  });
});

describe("two spends at the same moment", () => {
  // Two connections to one database file, as two requests would have.
  // What this cannot show from one thread: two spends at the very same instant.
  // What it does show is the mechanism the rule rests on: one write open at a time,
  // a wait with a limit, and the second spend reading the balance the first one left.
  test("they take turns: while one write is open the other waits, then reads the balance it left", () => {
    const folder = mkdtempSync(join(tmpdir(), "token-credits-"));
    const file = join(folder, "tokens.db");
    const first = open(file);
    const second = open(file, { waitMs: 50 });
    seedUsers(first);
    grant(first, { userId: SARA, amount: 70, key: K1, note: null });

    // The first connection has a write open: the spend of 50 has the turn.
    first.exec("BEGIN IMMEDIATE");
    const whileWaiting = spend(second, {
      userId: SARA,
      amount: 40,
      key: K3,
      note: null,
    });
    first.exec("ROLLBACK");

    // Now one after the other: together 50 and 40 are more than 70.
    const fifty = spend(first, {
      userId: SARA,
      amount: 50,
      key: K2,
      note: null,
    });
    const forty = spend(second, {
      userId: SARA,
      amount: 40,
      key: K3,
      note: null,
    });

    expect(whileWaiting).toEqual({ status: "busy" }); // it waited its 50 ms and wrote nothing
    expect(fifty).toMatchObject({ status: "done", balanceAfter: 20 });
    // It read 20, not 70.
    expect(forty).toEqual({
      status: "refused",
      balance: 20,
      held: 0,
      amount: 40,
    });
    const lines = first
      .prepare(
        "SELECT kind, amount, balance_after FROM transactions ORDER BY id",
      )
      .all();
    expect(lines).toEqual([
      { kind: "grant", amount: 70, balance_after: 70 },
      { kind: "spend", amount: 50, balance_after: 20 },
    ]);

    first.close();
    second.close();
    rmSync(folder, { recursive: true });
  });
});

describe("the one place a balance changes", () => {
  test("writeLine refuses to run outside a write transaction", () => {
    const line = {
      userId: SARA,
      kind: "grant" as const,
      amount: 10,
      balance: 0,
      key: K1,
      note: null,
      now: new Date(),
    };

    expect(() => writeLine(db, line)).toThrow(/inside one write/);
    expect(stateOf(SARA)).toEqual({ balance: 0, lines: [] });
  });
});
