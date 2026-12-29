// Reading: balances, histories, open holds, and one page of a table.
// Nothing in this file changes the database.

import type { Db } from "./open";
import type { Kind, Line, OpenHold, Page, UserDetails, UserRow } from "./types";

/** Every table shows 10 lines a page: a page reads a fixed number of rows however long the history is. */
export const PAGE_SIZE = 10;

/** A page number from the address. Anything that is not a whole number of 1 or more means page 1. */
export function parsePage(text: string | null): number {
  return parseId(text) ?? 1;
}

/** An id from the address: a whole number of 1 or more, or null. */
export function parseId(text: string | null | undefined): number | null {
  if (!text || !/^[0-9]+$/.test(text)) return null;
  const id = Number(text);
  return Number.isSafeInteger(id) && id >= 1 ? id : null;
}

export function listUsers(db: Db, page: number): Page<UserRow> {
  type Row = {
    id: number;
    name: string;
    balance: number;
    lastKind: Kind | null;
    lastAmount: number | null;
    lastAt: string | null;
  };

  return onePage(
    db,
    page,
    () => count(db, "SELECT count(*) AS total FROM users"),
    (offset) =>
      (
        db
          .prepare(
            // The join picks each user's newest line; a user with no lines gets nulls.
            `SELECT u.id, u.name, u.balance,
                    t.kind AS lastKind, t.amount AS lastAmount, t.created_at AS lastAt
               FROM users u
               LEFT JOIN transactions t
                 ON t.id = (SELECT max(id) FROM transactions WHERE user_id = u.id)
              ORDER BY u.id
              LIMIT ? OFFSET ?`,
          )
          .all(PAGE_SIZE, offset) as Row[]
      ).map((row) => ({
        id: row.id,
        name: row.name,
        balance: row.balance,
        last:
          row.lastKind === null
            ? null
            : {
                kind: row.lastKind,
                amount: row.lastAmount as number,
                createdAt: row.lastAt as string,
              },
      })),
  );
}

/** Every user's id and name, for the filter on the Transactions screen. */
export function listUserNames(db: Db): { id: number; name: string }[] {
  return db.prepare("SELECT id, name FROM users ORDER BY id").all() as {
    id: number;
    name: string;
  }[];
}

export function getUser(db: Db, id: number): UserDetails | null {
  const user = db
    .prepare(
      `SELECT u.id, u.name, u.balance,
              (SELECT coalesce(sum(amount), 0) FROM holds
                WHERE user_id = u.id AND state = 'open') AS held,
              (SELECT count(*) FROM users WHERE id <= u.id) AS position,
              (SELECT count(*) FROM users) AS count
         FROM users u
        WHERE u.id = ?`,
    )
    .get(id) as UserDetails | undefined;
  return user ?? null;
}

/**
 * History lines, newest first: one user's when `userId` is given, everybody's otherwise.
 * A `userId` that no user has is treated as no filter.
 */
export function listTransactions(
  db: Db,
  options: { userId?: number; page: number },
): Page<Line> {
  const userId =
    options.userId !== undefined && getUser(db, options.userId) !== null
      ? options.userId
      : undefined;

  const where = userId === undefined ? "" : "WHERE t.user_id = ?";
  const filter = userId === undefined ? [] : [userId];

  return onePage(
    db,
    options.page,
    () =>
      count(
        db,
        `SELECT count(*) AS total FROM transactions t ${where}`,
        filter,
      ),
    (offset) =>
      db
        .prepare(
          // The id rises with every line, so "newest first" is "highest id first".
          `SELECT t.id, t.user_id AS userId, u.name AS userName, t.kind, t.amount,
                  t.balance_after AS balanceAfter, t.note, t.created_at AS createdAt
             FROM transactions t
             JOIN users u ON u.id = t.user_id
             ${where}
            ORDER BY t.id DESC
            LIMIT ? OFFSET ?`,
        )
        .all(...filter, PAGE_SIZE, offset) as Line[],
  );
}

/** One user's open holds, newest first. */
export function listOpenHolds(
  db: Db,
  options: { userId: number; page: number },
): Page<OpenHold> {
  const { userId } = options;

  return onePage(
    db,
    options.page,
    () =>
      count(
        db,
        "SELECT count(*) AS total FROM holds WHERE user_id = ? AND state = 'open'",
        [userId],
      ),
    (offset) =>
      db
        .prepare(
          `SELECT id, amount, note, created_at AS createdAt
             FROM holds
            WHERE user_id = ? AND state = 'open'
            ORDER BY id DESC
            LIMIT ? OFFSET ?`,
        )
        .all(userId, PAGE_SIZE, offset) as OpenHold[],
  );
}

/**
 * Runs the steps as one read transaction: everything they read is seen at one
 * moment, so a write that lands meanwhile cannot look like a difference.
 */
export function inOneRead<T>(db: Db, steps: () => T): T {
  return db.transaction(steps)();
}

/** Every user's kept balance, by id. Read by the check. */
export function listBalances(
  db: Db,
): { id: number; name: string; balance: number }[] {
  return db
    .prepare("SELECT id, name, balance FROM users ORDER BY id")
    .all() as { id: number; name: string; balance: number }[];
}

/**
 * Every history line, oldest first within each user. Read by the check. The
 * rows are handed over one at a time, so the whole history is never held in
 * memory.
 */
export function walkLines(db: Db): IterableIterator<{
  userId: number;
  kind: Kind;
  amount: number;
  balanceAfter: number;
}> {
  return db
    .prepare(
      `SELECT user_id AS userId, kind, amount, balance_after AS balanceAfter
         FROM transactions
        ORDER BY user_id, id`,
    )
    .iterate() as IterableIterator<{
    userId: number;
    kind: Kind;
    amount: number;
    balanceAfter: number;
  }>;
}

function count(db: Db, sql: string, parameters: number[] = []): number {
  return (db.prepare(sql).get(...parameters) as { total: number }).total;
}

/**
 * Cuts one page out of a table. The database does the cutting (LIMIT and OFFSET).
 * The count and the rows are read inside one transaction, so they describe the same moment.
 * A page past the end becomes the last page.
 */
function onePage<T>(
  db: Db,
  wanted: number,
  total: () => number,
  rows: (offset: number) => T[],
): Page<T> {
  return db.transaction((): Page<T> => {
    const all = total();
    const pageCount = Math.max(1, Math.ceil(all / PAGE_SIZE));
    const page = Number.isInteger(wanted)
      ? Math.min(Math.max(1, wanted), pageCount)
      : 1;
    const offset = (page - 1) * PAGE_SIZE;
    const found = rows(offset);

    return {
      rows: found,
      total: all,
      page,
      pageCount,
      from: found.length === 0 ? 0 : offset + 1,
      to: offset + found.length,
    };
  })();
}
