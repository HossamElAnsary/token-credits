// The token rules: the only place where a balance changes.
// A plain module: it knows the database and nothing about the web framework.
// Holds (holds.ts) use the same steps: one write, the key first, then the
// free tokens, and writeLine() for the one line a settle writes.

import { MAX_NOTE, isAmount, isKey } from "./checks";
import type { Db } from "~/database/open";

export type Kind = "grant" | "spend";

/** One intent to grant or to spend, as the caller sends it. */
export type TokenRequest = {
  userId: number;
  amount: number;
  /** The idempotency key the caller made for this intent; every attempt carries the same one. */
  key: string | null;
  note: string | null;
};

export type Outcome =
  /** Written, or written by an earlier attempt with the same key (`replayed`). */
  | {
      status: "done";
      kind: Kind;
      amount: number;
      balanceAfter: number;
      replayed: boolean;
    }
  /** A spend larger than the free tokens: the balance minus what is held. Nothing was written and nothing is kept. */
  | { status: "refused"; balance: number; held: number; amount: number }
  /** The request itself is not well made. Nothing was written. */
  | {
      status: "invalid";
      reason: "amount" | "key" | "key_reused" | "note" | "user";
    }
  /** Another write held the database for longer than this one may wait. Nothing was written. */
  | Busy;

export type Busy = { status: "busy" };

export function grant(
  db: Db,
  request: TokenRequest,
  now: Date = new Date(),
): Outcome {
  return apply(db, "grant", request, now);
}

export function spend(
  db: Db,
  request: TokenRequest,
  now: Date = new Date(),
): Outcome {
  return apply(db, "spend", request, now);
}

function apply(db: Db, kind: Kind, request: TokenRequest, now: Date): Outcome {
  const { userId, amount, key, note } = request;

  // Is the request well made? Checked before the database is touched.
  if (!isAmount(amount)) return { status: "invalid", reason: "amount" };
  if (!isKey(key)) return { status: "invalid", reason: "key" };
  if (note !== null && note.length > MAX_NOTE)
    return { status: "invalid", reason: "note" };

  // Everything below is one write transaction: all of it is saved, or none of it.
  return inOneWrite(db, (): Outcome => {
    // 1. Is this key already recorded for this user?
    const used = findKey(db, userId, key);
    if (used) {
      // A repeat of a request that was already done: the first answer again, nothing written.
      if (used.for === kind && used.amount === amount) {
        return {
          status: "done",
          kind,
          amount,
          balanceAfter: used.balanceAfter,
          replayed: true,
        };
      }
      // The key came back with another request: a mistake of the caller. What it first did stays.
      return { status: "invalid", reason: "key_reused" };
    }

    // 2. How many tokens does the user have, and how many of them are held?
    const user = db
      .prepare("SELECT balance FROM users WHERE id = ?")
      .get(userId) as { balance: number } | undefined;
    if (!user) return { status: "invalid", reason: "user" };
    const held = heldOf(db, userId);

    // 3. Rule one: never spend more than is free. A refusal writes nothing and keeps nothing.
    if (kind === "spend" && amount > user.balance - held) {
      return { status: "refused", balance: user.balance, held, amount };
    }

    // 4. The history line and the new balance, saved together.
    const balanceAfter = writeLine(db, {
      userId,
      kind,
      amount,
      balance: user.balance,
      key,
      note,
      now,
    });

    return { status: "done", kind, amount, balanceAfter, replayed: false };
  });
}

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

/** What a key was used for before. */
export type Used =
  | { for: Kind; amount: number; balanceAfter: number }
  | { for: "hold"; holdId: number; amount: number }
  | { for: "settle"; holdId: number; amount: number; balanceAfter: number }
  | { for: "release"; holdId: number; amount: number };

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
