import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { open } from "./db";
import { grant } from "./rules";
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
