// Holds: tokens set aside now and charged later.
//
// hold() sets tokens aside. settle() charges the part that was really used, at
// most the amount held, and frees the rest. release() frees all of it.
//
// A hold changes no balance and is no history line. What it changes is rule
// one: the tokens a user can spend or hold are the balance minus the open
// holds. Only settle() charges, and it writes its one spend line through
// writeLine() in database/writes.ts, like every other spend. No SQL here.
//
// Each of the three is one write and carries a key, like a grant and a spend.

import type { Db } from "~/database/open";
import type { HeldRow, Used } from "~/database/types";
import {
  balanceOf,
  closeHold,
  findHold,
  findKey,
  heldOf,
  inOneWrite,
  placeHold,
  writeLine,
} from "~/database/writes";

import { MAX_NOTE, isAmount, isKey } from "./checks";
import type { HoldOutcome, TokenRequest } from "./types";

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
    const balance = balanceOf(db, userId);
    if (balance === null) return { status: "invalid", reason: "user" };
    const held = heldOf(db, userId);

    // 3. Rule one: never hold more than is free.
    if (amount > balance - held) {
      return { status: "refused", kind: "hold", balance, held, amount };
    }

    // 4. The hold. The balance stays as it is.
    const holdId = placeHold(db, { userId, amount, key, note, now });

    return { ...done, holdId, replayed: false };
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
    closeHold(db, holdId, "settled", key, now);
    const balance = balanceOf(db, userId);
    // The hold was found for this user, and the database refuses a hold
    // without its user: a missing user here is damage, and must be loud.
    if (balance === null)
      throw new Error(`User ${userId} has a hold but does not exist`);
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

    closeHold(db, holdId, "released", key, now);

    return { ...done, replayed: false };
  });
}

/**
 * The first two steps of a settle and of a release: what was this key used for
 * before, and which hold of this user is meant.
 */
function openHold(
  db: Db,
  userId: number,
  holdId: number,
  key: string,
): { used: Used | null; held: HeldRow } | HoldOutcome {
  const used = findKey(db, userId, key);
  const held = findHold(db, userId, holdId);

  if (!held) {
    // A key that already did something else is the caller's first mistake.
    return used
      ? { status: "invalid", reason: "key_reused" }
      : { status: "invalid", reason: "hold" };
  }
  return { used, held };
}
