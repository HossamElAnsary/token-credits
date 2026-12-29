// The steps of one write, and the only SQL that changes anything.
//
// The rules (tokens/rules.ts, tokens/holds.ts) decide; they call these steps
// inside inOneWrite(), in their own order. writeLine() is the only place a
// balance changes.

import type { Db } from "./open";
import type { Busy, HeldRow, Kind, Used } from "./types";

/**
 * Runs the steps as one write transaction, or answers "busy".
 *
 * "immediate": the transaction is a write transaction from its first step.
 * SQLite lets only one be open at a time, so a second grant, spend or hold
 * waits here, and reads the key and the balance only after the first one has
 * finished.
 */
export function inOneWrite<T>(db: Db, steps: () => T): T | Busy {
  try {
    return db.transaction(steps).immediate();
  } catch (error) {
    if (isBusy(error)) return { status: "busy" };
    // Anything else, such as one of the database's nets catching something,
    // is a fault in this code and must be loud.
    throw error;
  }
}

/**
 * Looks a user's key up in every place a key is kept: the history lines, the
 * holds that were placed, and the holds that were settled or released. A key
 * exists once per user, whatever it was used for. Null: the key is new.
 */
export function findKey(db: Db, userId: number, key: string): Used | null {
  const line = db
    .prepare(
      `SELECT kind, amount, balance_after AS balanceAfter
         FROM transactions
        WHERE user_id = ? AND idempotency_key = ?`,
    )
    .get(userId, key) as
    { kind: Kind; amount: number; balanceAfter: number } | undefined;
  const closed = db
    .prepare(
      `SELECT id AS holdId, amount, state FROM holds
        WHERE user_id = ? AND closing_key = ?`,
    )
    .get(userId, key) as
    | { holdId: number; amount: number; state: "settled" | "released" }
    | undefined;

  if (closed?.state === "released") {
    return { for: "release", holdId: closed.holdId, amount: closed.amount };
  }
  if (closed) {
    // A settle wrote a spend line with this same key; the line says how much
    // was charged. Without the line the database is damaged: say so loudly.
    if (!line)
      throw new Error(`Hold ${closed.holdId} is settled but has no spend line`);
    return { for: "settle", holdId: closed.holdId, ...amountsOf(line) };
  }
  if (line) return { for: line.kind, ...amountsOf(line) };

  const placed = db
    .prepare(
      `SELECT id AS holdId, amount FROM holds
        WHERE user_id = ? AND idempotency_key = ?`,
    )
    .get(userId, key) as { holdId: number; amount: number } | undefined;
  return placed ? { for: "hold", ...placed } : null;
}

function amountsOf(line: { amount: number; balanceAfter: number }) {
  return { amount: line.amount, balanceAfter: line.balanceAfter };
}

/** The tokens of a user that are set aside by open holds. */
export function heldOf(db: Db, userId: number): number {
  const { held } = db
    .prepare(
      `SELECT coalesce(sum(amount), 0) AS held FROM holds
        WHERE user_id = ? AND state = 'open'`,
    )
    .get(userId) as { held: number };
  return held;
}

/**
 * Writes one history line and the new balance, together. The only place a
 * balance changes. It must be called inside one write (`inOneWrite`), after the
 * key and the free tokens were checked there. Returns the balance after.
 */
export function writeLine(
  db: Db,
  line: {
    userId: number;
    kind: Kind;
    amount: number;
    /** The balance read inside this same write. */
    balance: number;
    key: string;
    note: string | null;
    now: Date;
  },
): number {
  const { userId, kind, amount, balance, key, note, now } = line;
  // The balance handed in is only true inside the write that read it.
  if (!db.inTransaction) {
    throw new Error("writeLine must be called inside one write (inOneWrite)");
  }
  const balanceAfter = kind === "grant" ? balance + amount : balance - amount;

  db.prepare(
    `INSERT INTO transactions (user_id, kind, amount, balance_after, idempotency_key, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(userId, kind, amount, balanceAfter, key, note, now.toISOString());
  db.prepare("UPDATE users SET balance = ? WHERE id = ?").run(
    balanceAfter,
    userId,
  );
  return balanceAfter;
}

/** A user's kept balance, or null when there is no such user. */
export function balanceOf(db: Db, userId: number): number | null {
  const user = db
    .prepare("SELECT balance FROM users WHERE id = ?")
    .get(userId) as { balance: number } | undefined;
  return user ? user.balance : null;
}

/** Adds an open hold and gives its id. The balance stays as it is. */
export function placeHold(
  db: Db,
  hold: {
    userId: number;
    amount: number;
    key: string;
    note: string | null;
    now: Date;
  },
): number {
  const { userId, amount, key, note, now } = hold;
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO holds (user_id, amount, state, idempotency_key, note, created_at)
       VALUES (?, ?, 'open', ?, ?, ?)`,
    )
    .run(userId, amount, key, note, now.toISOString());
  return Number(lastInsertRowid);
}

/** One hold of one user, open or closed; null when that user has no such hold. */
export function findHold(
  db: Db,
  userId: number,
  holdId: number,
): HeldRow | null {
  const held = db
    .prepare(
      "SELECT amount, state, note FROM holds WHERE id = ? AND user_id = ?",
    )
    .get(holdId, userId) as HeldRow | undefined;
  return held ?? null;
}

/** Closes a hold: settled or released, with the key of the request that closed it. */
export function closeHold(
  db: Db,
  holdId: number,
  state: "settled" | "released",
  key: string,
  now: Date,
): void {
  db.prepare(
    "UPDATE holds SET state = ?, closing_key = ?, closed_at = ? WHERE id = ?",
  ).run(state, key, now.toISOString(), holdId);
}

/** True when SQLite gave up waiting for another write to finish. */
function isBusy(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("SQLITE_BUSY")
  );
}
