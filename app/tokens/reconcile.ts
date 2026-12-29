// Reconciliation: do the kept balances match the history?
// It reads and reports. It repairs nothing.

import type { Db } from "~/database/open";
import type { Kind } from "./rules";

export type Mismatch = {
  userId: number;
  userName: string;
  /** The number in the users table. */
  kept: number;
  /** The user's grants minus the user's spends. */
  fromHistory: number;
  /**
   * The first line whose "balance after" does not follow from the line before
   * it. `position` counts the user's lines from the oldest, starting at 1.
   * Null when every line follows and only the kept balance is off.
   */
  firstBadLine: { position: number; found: number; expected: number } | null;
};

export type Check = {
  /** How many users were checked: all of them. */
  users: number;
  /** How many lines were read: all of them, never one page. */
  lines: number;
  mismatches: Mismatch[];
};

type Running = {
  user: { id: number; name: string; balance: number };
  fromHistory: number;
  position: number;
  lastAfter: number;
  firstBadLine: Mismatch["firstBadLine"];
};

/**
 * Two checks for every user:
 *   1. the total: grants minus spends equal the kept balance;
 *   2. line by line: each line's "balance after" is the one before it, plus or
 *      minus its own amount. This shows where the numbers stop agreeing.
 *
 * Grant and spend write a line and the balance in one transaction, so the two
 * can only disagree through a fault in the code, an edit of the database file
 * by hand, or a restored copy. This is the alarm for those.
 */
export function checkBalances(db: Db): Check {
  // One read transaction: the users and the lines are seen at one moment, so
  // a grant that lands while the check runs cannot look like a difference.
  const read = db.transaction((): Check => {
    const users = db
      .prepare("SELECT id, name, balance FROM users ORDER BY id")
      .all() as { id: number; name: string; balance: number }[];

    const running = new Map<number, Running>(
      users.map((user) => [
        user.id,
        { user, fromHistory: 0, position: 0, lastAfter: 0, firstBadLine: null },
      ]),
    );

    // Oldest first within each user. The rows are walked one at a time, so
    // the whole history is never held in memory.
    const lines = db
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

    let count = 0;
    for (const line of lines) {
      count += 1;
      const user = running.get(line.userId);
      // The database refuses a line without a user (a foreign key), so this
      // means the file was changed with that rule switched off. Said loudly:
      // a check that skipped such a line would report a match it has not seen.
      if (!user) {
        throw new Error(
          `A history line belongs to no user (id ${line.userId})`,
        );
      }

      const change = line.kind === "grant" ? line.amount : -line.amount;
      const expected = user.lastAfter + change;
      user.position += 1;
      user.fromHistory += change;
      if (user.firstBadLine === null && line.balanceAfter !== expected) {
        user.firstBadLine = {
          position: user.position,
          found: line.balanceAfter,
          expected,
        };
      }
      user.lastAfter = line.balanceAfter;
    }

    const mismatches: Mismatch[] = [];
    for (const { user, fromHistory, firstBadLine } of running.values()) {
      if (fromHistory !== user.balance || firstBadLine !== null) {
        mismatches.push({
          userId: user.id,
          userName: user.name,
          kept: user.balance,
          fromHistory,
          firstBadLine,
        });
      }
    }

    return { users: users.length, lines: count, mismatches };
  });

  return read();
}
