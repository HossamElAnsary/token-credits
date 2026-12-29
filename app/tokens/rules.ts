// The token rules: a grant and a spend, as decisions.
// A plain module: it knows nothing about the web framework, and it holds no
// SQL. The steps of one write (the key, the balance, the held tokens, the
// line) are in database/writes.ts; holds (holds.ts) use the same steps.

import type { Db } from "~/database/open";
import type { Kind } from "~/database/types";
import {
  balanceOf,
  findKey,
  heldOf,
  inOneWrite,
  writeLine,
} from "~/database/writes";

import { MAX_NOTE, isAmount, isKey } from "./checks";
import type { Outcome, TokenRequest } from "./types";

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
    const balance = balanceOf(db, userId);
    if (balance === null) return { status: "invalid", reason: "user" };
    const held = heldOf(db, userId);

    // 3. Rule one: never spend more than is free. A refusal writes nothing and keeps nothing.
    if (kind === "spend" && amount > balance - held) {
      return { status: "refused", balance, held, amount };
    }

    // 4. The history line and the new balance, saved together.
    const balanceAfter = writeLine(db, {
      userId,
      kind,
      amount,
      balance,
      key,
      note,
      now,
    });

    return { status: "done", kind, amount, balanceAfter, replayed: false };
  });
}
