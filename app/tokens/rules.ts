// The token rules: the only place where a balance changes.
// A plain module: it knows the database and nothing about the web framework.

import { MAX_NOTE, isAmount, isKey } from "./checks";
import type { Db } from "./db";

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
  /** A spend larger than the balance. Nothing was written and nothing is kept. */
  | { status: "refused"; balance: number; amount: number }
  /** The request itself is not well made. Nothing was written. */
  | {
      status: "invalid";
      reason: "amount" | "key" | "key_reused" | "note" | "user";
    }
  /** Another write held the database for longer than this one may wait. Nothing was written. */
  | { status: "busy" };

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
  const steps = db.transaction((): Outcome => {
    // 1. Is this key already recorded for this user?
    const earlier = db
      .prepare(
        `SELECT kind, amount, balance_after AS balanceAfter
           FROM transactions
          WHERE user_id = ? AND idempotency_key = ?`,
      )
      .get(userId, key) as
      { kind: Kind; amount: number; balanceAfter: number } | undefined;

    if (earlier) {
      // The key came back with another request: a mistake of the caller. The first line stays.
      if (earlier.kind !== kind || earlier.amount !== amount) {
        return { status: "invalid", reason: "key_reused" };
      }
      // A repeat of a request that was already done: the first answer again, nothing written.
      return {
        status: "done",
        kind,
        amount,
        balanceAfter: earlier.balanceAfter,
        replayed: true,
      };
    }

    // 2. How many tokens does the user have?
    const user = db
      .prepare("SELECT balance FROM users WHERE id = ?")
      .get(userId) as { balance: number } | undefined;
    if (!user) return { status: "invalid", reason: "user" };

    // 3. Rule one: never spend more than the balance. A refusal writes nothing and keeps nothing.
    if (kind === "spend" && amount > user.balance) {
      return { status: "refused", balance: user.balance, amount };
    }

    // 4. The history line and the new balance, saved together.
    const balanceAfter =
      kind === "grant" ? user.balance + amount : user.balance - amount;
    db.prepare(
      `INSERT INTO transactions (user_id, kind, amount, balance_after, idempotency_key, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(userId, kind, amount, balanceAfter, key, note, now.toISOString());
    db.prepare("UPDATE users SET balance = ? WHERE id = ?").run(
      balanceAfter,
      userId,
    );

    return { status: "done", kind, amount, balanceAfter, replayed: false };
  });

  try {
    // "immediate": the transaction is a write transaction from its first step.
    // SQLite lets only one be open at a time, so a second grant or spend waits here,
    // and reads the key and the balance only after the first one has finished.
    return steps.immediate();
  } catch (error) {
    if (isBusy(error)) return { status: "busy" };
    // Anything else, such as one of the database's two nets catching something,
    // is a fault in this code and must be loud.
    throw error;
  }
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
