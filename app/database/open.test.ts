import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { expect, test } from "vitest";

import { open } from "./open";
import { hold } from "~/tokens/holds";
import { grant } from "~/tokens/rules";
import { seedUsers } from "./seed";

// These tests go around the token rules on purpose and write to the tables
// directly: they show that the database itself refuses the two things that
// must never happen, even if the code above it were wrong.

test("the database refuses a balance below zero", () => {
  const db = open(":memory:");
  seedUsers(db);

  const overdraw = db.prepare("UPDATE users SET balance = -1 WHERE id = 1");

  expect(() => overdraw.run()).toThrow(/CHECK constraint failed/);
});

test("the database refuses the same key twice for one user, and allows it for two users", () => {
  const db = open(":memory:");
  seedUsers(db);
  const line = db.prepare(
    `INSERT INTO transactions (user_id, kind, amount, balance_after, idempotency_key, created_at)
     VALUES (?, 'grant', 10, 10, 'key-00000001', '2026-12-28T10:00:00.000Z')`,
  );

  line.run(1);

  expect(() => line.run(1)).toThrow(/UNIQUE constraint failed/);
  expect(() => line.run(2)).not.toThrow();
});

test("the five seeded users start with no tokens", () => {
  const db = open(":memory:");
  seedUsers(db);

  const users = db
    .prepare("SELECT id, name, balance FROM users ORDER BY id")
    .all();

  expect(users).toEqual([
    { id: 1, name: "Sara", balance: 0 },
    { id: 2, name: "Omar", balance: 0 },
    { id: 3, name: "Lina", balance: 0 },
    { id: 4, name: "Youssef", balance: 0 },
    { id: 5, name: "Nour", balance: 0 },
  ]);
});

test("open() makes the folder of a new database file", () => {
  const folder = mkdtempSync(join(tmpdir(), "token-credits-"));
  const file = join(folder, "nested", "tokens.db");

  const db = open(file);
  db.close();

  expect(existsSync(file)).toBe(true);
  rmSync(folder, { recursive: true });
});

test("the database refuses changing a history line", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });

  const change = db.prepare("UPDATE transactions SET amount = 1");

  expect(() => change.run()).toThrow(/only added/);
});

test("the database refuses deleting a history line", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });

  const remove = db.prepare("DELETE FROM transactions");

  expect(() => remove.run()).toThrow(/only added/);
});

test("the database refuses replacing a history line", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });
  const { id } = db.prepare("SELECT id FROM transactions").get() as {
    id: number;
  };

  // "INSERT OR REPLACE" removes the old row and writes a new one in its place.
  const replace = db.prepare(
    `INSERT OR REPLACE INTO transactions
       (id, user_id, kind, amount, balance_after, idempotency_key, note, created_at)
     VALUES (?, 1, 'grant', 1, 1, 'line-0002', NULL, '2026-12-29T00:00:00.000Z')`,
  );

  expect(() => replace.run(id)).toThrow(/only added/);
  expect(db.prepare("SELECT amount FROM transactions").all()).toEqual([
    { amount: 100 },
  ]);
});

// Holds change rule one: a user can never spend or hold more than is free.
// The database keeps its half of that too: the open holds of a user never
// add up to more than the balance, from whichever side it is tried.

test("the database refuses an open hold larger than what the balance still covers", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });
  const place = db.prepare(
    `INSERT INTO holds (user_id, amount, state, idempotency_key, created_at)
     VALUES (1, ?, 'open', ?, '2026-12-29T00:00:00.000Z')`,
  );

  place.run(60, "hold-0001");

  expect(() => place.run(41, "hold-0002")).toThrow(/more than the balance/);
  expect(() => place.run(40, "hold-0003")).not.toThrow();
});

test("the database refuses a balance below the open holds", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });
  db.prepare(
    `INSERT INTO holds (user_id, amount, state, idempotency_key, created_at)
     VALUES (1, 60, 'open', 'hold-0001', '2026-12-29T00:00:00.000Z')`,
  ).run();
  const lower = db.prepare("UPDATE users SET balance = ? WHERE id = 1");

  expect(() => lower.run(59)).toThrow(/below the held tokens/);
  expect(() => lower.run(60)).not.toThrow();
});

test("the database refuses reopening a closed hold, and changing a hold's amount", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });
  db.prepare(
    `INSERT INTO holds (user_id, amount, state, idempotency_key, created_at)
     VALUES (1, 60, 'open', 'hold-0001', '2026-12-29T00:00:00.000Z')`,
  ).run();

  expect(() => db.prepare("UPDATE holds SET amount = 100").run()).toThrow(
    /closed once/,
  );

  db.prepare(
    "UPDATE holds SET state = 'released', closing_key = 'hold-0002'",
  ).run();

  expect(() =>
    db.prepare("UPDATE holds SET state = 'open', closing_key = NULL").run(),
  ).toThrow(/closed once/);
});

test("a database file made before holds existed gets the holds table when it is opened", () => {
  const folder = mkdtempSync(join(tmpdir(), "tokens-"));
  const file = join(folder, "tokens.db");
  // The two tables as they were, with one user who has 100 tokens.
  const old = new Database(file);
  old.exec(
    `CREATE TABLE users (
       id INTEGER PRIMARY KEY, name TEXT NOT NULL,
       balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0)
     ) STRICT;
     CREATE TABLE transactions (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       user_id INTEGER NOT NULL REFERENCES users (id),
       kind TEXT NOT NULL CHECK (kind IN ('grant', 'spend')),
       amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000000),
       balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
       idempotency_key TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL,
       UNIQUE (user_id, idempotency_key)
     ) STRICT;
     INSERT INTO users (id, name, balance) VALUES (1, 'Sara', 100);
     INSERT INTO transactions (user_id, kind, amount, balance_after, idempotency_key, created_at)
     VALUES (1, 'grant', 100, 100, 'line-0001', '2026-12-28T10:00:00.000Z');`,
  );
  old.close();

  const db = open(file);

  expect(
    hold(db, { userId: 1, amount: 60, key: "hold-0001", note: null }),
  ).toMatchObject({ status: "done" });
  expect(
    hold(db, { userId: 1, amount: 41, key: "hold-0002", note: null }),
  ).toMatchObject({ status: "refused", held: 60 });
  db.close();
  rmSync(folder, { recursive: true });
});

test("the database refuses deleting a hold, and replacing one", () => {
  const db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: 1, amount: 100, key: "line-0001", note: null });
  db.prepare(
    `INSERT INTO holds (user_id, amount, state, idempotency_key, closing_key, created_at)
     VALUES (1, 60, 'released', 'hold-0001', 'hold-0002', '2026-12-29T00:00:00.000Z')`,
  ).run();

  expect(() => db.prepare("DELETE FROM holds").run()).toThrow(/never deleted/);
  // "INSERT OR REPLACE" would bring a closed hold back as an open one.
  const reopen = db.prepare(
    `INSERT OR REPLACE INTO holds (id, user_id, amount, state, idempotency_key, created_at)
     VALUES (1, 1, 100, 'open', 'hold-0003', '2026-12-29T00:00:00.000Z')`,
  );
  expect(() => reopen.run()).toThrow(/never deleted/);
  expect(db.prepare("SELECT amount, state FROM holds").all()).toEqual([
    { amount: 60, state: "released" },
  ]);
});
