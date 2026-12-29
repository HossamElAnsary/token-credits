// Holds: tokens set aside now and charged later.
//
// hold() sets tokens aside. settle() charges the part that was really used, at
// most the amount held, and frees the rest. release() frees all of it.
//
// A hold changes no balance and is no history line. What it changes is rule
// one: the tokens a user can spend or hold are the balance minus the open
// holds. Only settle() charges, and it writes its one spend line through
// writeLine() in rules.ts, like every other spend.
//
// Each of the three is one write and carries a key, like a grant and a spend.

import { MAX_NOTE, isAmount, isKey } from "./checks";
import type { Db } from "~/database/open";
import {
  type Busy,
  type TokenRequest,
  findKey,
  heldOf,
  inOneWrite,
  writeLine,
} from "./rules";

export type HoldOutcome =
  /** Done, or done by an earlier attempt with the same key (`replayed`). */
  | {
      status: "done";
      kind: "hold";
      holdId: number;
      amount: number;
      replayed: boolean;
    }
  | {
      status: "done";
      kind: "settle";
      holdId: number;
      /** What was charged. */
      amount: number;
      /** The rest of the hold, free again. */
      givenBack: number;
      balanceAfter: number;
      replayed: boolean;
    }
  | {
      status: "done";
      kind: "release";
      holdId: number;
      amount: number;
      replayed: boolean;
    }
  /** A hold larger than the free tokens. Nothing was written and nothing is kept. */
  | {
      status: "refused";
      kind: "hold";
      balance: number;
      held: number;
      amount: number;
    }
  /** The hold was settled or released before, by another request. Nothing was written. */
  | { status: "closed"; state: "settled" | "released" }
  /** The request itself is not well made. Nothing was written. */
  | {
      status: "invalid";
      reason:
        | "amount"
        | "key"
        | "key_reused"
        | "note"
        | "user"
        /** No such hold for this user. */
        | "hold"
        /** A settle for more than the hold. */
        | "over";
    }
  | Busy;

/** Sets tokens aside. Refused when it asks for more than is free. */
export function hold(
  db: Db,
  request: TokenRequest,
  now: Date = new Date(),
): HoldOutcome {
  const { userId, amount, key, note } = request;

  if (!isAmount(amount)) return { status: "invalid", reason: "amount" };
  if (!isKey(key)) return { status: "invalid", reason: "key" };
  if (note !== null && note.length > MAX_NOTE)
    return { status: "invalid", reason: "note" };
  const done = { status: "done", kind: "hold", amount } as const;

  return inOneWrite(db, (): HoldOutcome => {
    // 1. Is this key already recorded for this user?
    const used = findKey(db, userId, key);
    if (used) {
      if (used.for === "hold" && used.amount === amount) {
        return { ...done, holdId: used.holdId, replayed: true };
      }
      return { status: "invalid", reason: "key_reused" };
    }

    // 2. How many tokens does the user have, and how many of them are held?
    const user = db
      .prepare("SELECT balance FROM users WHERE id = ?")
      .get(userId) as { balance: number } | undefined;
    if (!user) return { status: "invalid", reason: "user" };
    const held = heldOf(db, userId);

    // 3. Rule one: never hold more than is free.
    if (amount > user.balance - held) {
      return {
        status: "refused",
        kind: "hold",
        balance: user.balance,
        held,
        amount,
      };
    }

    // 4. The hold. The balance stays as it is.
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO holds (user_id, amount, state, idempotency_key, note, created_at)
         VALUES (?, ?, 'open', ?, ?, ?)`,
      )
      .run(userId, amount, key, note, now.toISOString());

    return { ...done, holdId: Number(lastInsertRowid), replayed: false };
  });
}

/** Charges `amount` of a hold, at most the amount held, and frees the rest. */
export function settle(
  db: Db,
  request: {
    userId: number;
    holdId: number;
    amount: number;
    key: string | null;
  },
  now: Date = new Date(),
): HoldOutcome {
  const { userId, holdId, amount, key } = request;

  if (!isAmount(amount)) return { status: "invalid", reason: "amount" };
  if (!isKey(key)) return { status: "invalid", reason: "key" };

  return inOneWrite(db, (): HoldOutcome => {
    const found = openHold(db, userId, holdId, key);
    if ("status" in found) return found;
    const { used, held } = found;
    const done = { status: "done", kind: "settle", holdId, amount } as const;
    const givenBack = held.amount - amount;

    if (used) {
      if (
        used.for === "settle" &&
        used.holdId === holdId &&
        used.amount === amount
      ) {
        const { balanceAfter } = used;
        return { ...done, givenBack, balanceAfter, replayed: true };
      }
      return { status: "invalid", reason: "key_reused" };
    }
    if (held.state !== "open") return { status: "closed", state: held.state };
    if (amount > held.amount) return { status: "invalid", reason: "over" };

    // The hold is closed first and the charge written second: the database
    // itself refuses a balance below the open holds, and until the hold is
    // closed it still counts as one.
    close(db, holdId, "settled", key, now);
    const { balance } = db
      .prepare("SELECT balance FROM users WHERE id = ?")
      .get(userId) as { balance: number };
    // The spend line carries the settle's key and the hold's note. The balance
    // is enough by rule one: what is held could not be spent meanwhile.
    const balanceAfter = writeLine(db, {
      userId,
      kind: "spend",
      amount,
      balance,
      key,
      note: held.note,
      now,
    });

    return { ...done, givenBack, balanceAfter, replayed: false };
  });
}

/** Frees all of a hold. No history line: nothing was charged. */
export function release(
  db: Db,
  request: { userId: number; holdId: number; key: string | null },
  now: Date = new Date(),
): HoldOutcome {
  const { userId, holdId, key } = request;

  if (!isKey(key)) return { status: "invalid", reason: "key" };

  return inOneWrite(db, (): HoldOutcome => {
    const found = openHold(db, userId, holdId, key);
    if ("status" in found) return found;
    const { used, held } = found;
    const done = {
      status: "done",
      kind: "release",
      holdId,
      amount: held.amount,
    } as const;

    if (used) {
      if (used.for === "release" && used.holdId === holdId) {
        return { ...done, replayed: true };
      }
      return { status: "invalid", reason: "key_reused" };
    }
    if (held.state !== "open") return { status: "closed", state: held.state };

    close(db, holdId, "released", key, now);

    return { ...done, replayed: false };
  });
}

type HeldRow = {
  amount: number;
  state: "open" | "settled" | "released";
  note: string | null;
};

/**
 * The first two steps of a settle and of a release: what was this key used for
 * before, and which hold of this user is meant.
 */
function openHold(
  db: Db,
  userId: number,
  holdId: number,
  key: string,
): { used: ReturnType<typeof findKey>; held: HeldRow } | HoldOutcome {
  const used = findKey(db, userId, key);
  const held = db
    .prepare(
      "SELECT amount, state, note FROM holds WHERE id = ? AND user_id = ?",
    )
    .get(holdId, userId) as HeldRow | undefined;

  if (!held) {
    // A key that already did something else is the caller's first mistake.
    return used
      ? { status: "invalid", reason: "key_reused" }
      : { status: "invalid", reason: "hold" };
  }
  return { used, held };
}

function close(
  db: Db,
  holdId: number,
  state: "settled" | "released",
  key: string,
  now: Date,
) {
  db.prepare(
    "UPDATE holds SET state = ?, closing_key = ?, closed_at = ? WHERE id = ?",
  ).run(state, key, now.toISOString(), holdId);
}
