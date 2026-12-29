import { beforeEach, expect, test } from "vitest";

import { type Db, open } from "./open";
import {
  getUser,
  inOneRead,
  listBalances,
  listTransactions,
  listUserNames,
  listUsers,
  parseId,
  parsePage,
  walkLines,
} from "./reads";
import { grant } from "~/tokens/rules";
import { seedIfEmpty, seedUsers } from "./seed";

const SARA = 1;
const LINA = 3;

let db: Db;

beforeEach(() => {
  db = open(":memory:");
});

/** Gives one user `count` grants of 1 token: a history of `count` lines, with balances 1, 2, 3 … */
function grantOneToken(userId: number, count: number) {
  for (let n = 1; n <= count; n++) {
    grant(db, {
      userId,
      amount: 1,
      key: `key-${String(n).padStart(8, "0")}`,
      note: `line ${n}`,
    });
  }
}

test("the seeded data: five users, their balances and seven lines", () => {
  seedIfEmpty(db);

  const users = db.prepare("SELECT name, balance FROM users ORDER BY id").all();
  const { lines } = db
    .prepare("SELECT count(*) AS lines FROM transactions")
    .get() as { lines: number };

  expect(users).toEqual([
    { name: "Sara", balance: 70 },
    { name: "Omar", balance: 40 },
    { name: "Lina", balance: 0 },
    { name: "Youssef", balance: 250 },
    { name: "Nour", balance: 15 },
  ]);
  expect(lines).toBe(7);
});

test("seeding again changes nothing: a restart does not grant the tokens twice", () => {
  seedIfEmpty(db);
  seedIfEmpty(db);

  const { users } = db.prepare("SELECT count(*) AS users FROM users").get() as {
    users: number;
  };
  const { lines } = db
    .prepare("SELECT count(*) AS lines FROM transactions")
    .get() as { lines: number };

  expect(users).toBe(5);
  expect(lines).toBe(7);
});

test("the users list gives each balance and the last activity; a user with no lines has none", () => {
  seedIfEmpty(db);

  const page = listUsers(db, 1);

  expect(page).toMatchObject({
    total: 5,
    page: 1,
    pageCount: 1,
    from: 1,
    to: 5,
  });
  expect(page.rows[0]).toEqual({
    id: 1,
    name: "Sara",
    balance: 70,
    last: { kind: "spend", amount: 30, createdAt: "2026-12-28T10:15:00.000Z" },
  });
  expect(page.rows[2]).toEqual({ id: 3, name: "Lina", balance: 0, last: null });
});

test("one user: the balance and the place among the users", () => {
  seedIfEmpty(db);

  expect(getUser(db, 4)).toEqual({
    id: 4,
    name: "Youssef",
    balance: 250,
    held: 0,
    position: 4,
    count: 5,
  });
  expect(getUser(db, 99)).toBeNull();
});

test("the names for the filter, in the order of the users list", () => {
  seedIfEmpty(db);

  expect(listUserNames(db).map((user) => user.name)).toEqual([
    "Sara",
    "Omar",
    "Lina",
    "Youssef",
    "Nour",
  ]);
});

test("a history of 25 lines: page 2 holds lines 11 to 20, newest first", () => {
  seedUsers(db);
  grantOneToken(SARA, 25);

  const page = listTransactions(db, { userId: SARA, page: 2 });

  expect(page).toMatchObject({
    total: 25,
    page: 2,
    pageCount: 3,
    from: 11,
    to: 20,
  });
  expect(page.rows).toHaveLength(10);
  // Newest first: page 1 holds lines 25 to 16, so page 2 starts at the 15th line written.
  expect(page.rows[0]).toMatchObject({ note: "line 15", balanceAfter: 15 });
  expect(page.rows[9]).toMatchObject({ note: "line 6", balanceAfter: 6 });
});

test("the last page holds what is left", () => {
  seedUsers(db);
  grantOneToken(SARA, 25);

  const page = listTransactions(db, { userId: SARA, page: 3 });

  expect(page).toMatchObject({
    total: 25,
    page: 3,
    pageCount: 3,
    from: 21,
    to: 25,
  });
  expect(page.rows).toHaveLength(5);
});

test("a page past the end is the last page", () => {
  seedUsers(db);
  grantOneToken(SARA, 25);

  const page = listTransactions(db, { userId: SARA, page: 999 });

  expect(page).toMatchObject({ page: 3, pageCount: 3, from: 21, to: 25 });
});

test("an empty history is page 1 of 1, with nothing to count", () => {
  seedUsers(db);

  const page = listTransactions(db, { userId: LINA, page: 1 });

  expect(page).toEqual({
    rows: [],
    total: 0,
    page: 1,
    pageCount: 1,
    from: 0,
    to: 0,
  });
});

test("all transactions: every user's lines in one list, newest first, each with the user's name", () => {
  seedIfEmpty(db);

  const page = listTransactions(db, { page: 1 });

  expect(page).toMatchObject({ total: 7, pageCount: 1, from: 1, to: 7 });
  expect(page.rows[0]).toEqual({
    id: 7,
    userId: 5,
    userName: "Nour",
    kind: "spend",
    amount: 5,
    balanceAfter: 15,
    note: "Document summary",
    createdAt: "2026-12-28T11:12:00.000Z",
  });
  expect(page.rows[6]).toMatchObject({
    userName: "Youssef",
    kind: "grant",
    amount: 300,
    note: "Annual plan",
  });
});

test("the filter by user; a user that does not exist means no filter", () => {
  seedIfEmpty(db);

  const sara = listTransactions(db, { userId: SARA, page: 1 });
  const nobody = listTransactions(db, { userId: 99, page: 1 });

  expect(sara.total).toBe(2);
  expect(sara.rows.map((line) => line.userName)).toEqual(["Sara", "Sara"]);
  expect(nobody.total).toBe(7);
});

test("a line never carries the key", () => {
  seedIfEmpty(db);

  const [line] = listTransactions(db, { page: 1 }).rows;

  expect(Object.keys(line).filter((name) => /key/i.test(name))).toEqual([]);
});

test.each([
  [null, 1],
  ["", 1],
  ["0", 1],
  ["-2", 1],
  ["abc", 1],
  ["2.5", 1],
  ["3", 3],
])("parsePage(%j) is %i", (text, page) => {
  expect(parsePage(text)).toBe(page);
});

test.each([
  ["3", 3],
  ["abc", null],
  ["0", null],
  ["1.5", null],
  ["", null],
  [undefined, null],
  [null, null],
])("parseId(%j) is %j", (text, id) => {
  expect(parseId(text)).toBe(id);
});

test("listBalances gives every user's kept balance, by id", () => {
  seedIfEmpty(db);

  expect(listBalances(db)).toEqual([
    { id: 1, name: "Sara", balance: 70 },
    { id: 2, name: "Omar", balance: 40 },
    { id: 3, name: "Lina", balance: 0 },
    { id: 4, name: "Youssef", balance: 250 },
    { id: 5, name: "Nour", balance: 15 },
  ]);
});

test("walkLines gives every line, oldest first within each user", () => {
  seedIfEmpty(db);

  expect([...walkLines(db)]).toEqual([
    { userId: 1, kind: "grant", amount: 100, balanceAfter: 100 },
    { userId: 1, kind: "spend", amount: 30, balanceAfter: 70 },
    { userId: 2, kind: "grant", amount: 40, balanceAfter: 40 },
    { userId: 4, kind: "grant", amount: 300, balanceAfter: 300 },
    { userId: 4, kind: "spend", amount: 50, balanceAfter: 250 },
    { userId: 5, kind: "grant", amount: 20, balanceAfter: 20 },
    { userId: 5, kind: "spend", amount: 5, balanceAfter: 15 },
  ]);
});

test("inOneRead gives back what its steps return", () => {
  seedIfEmpty(db);

  expect(inOneRead(db, () => listBalances(db).length)).toBe(5);
});
