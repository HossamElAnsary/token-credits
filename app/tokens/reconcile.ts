// Reconciliation: do the kept balances match the history?
// It reads and reports. It repairs nothing.

import type { Db } from "~/database/open";
import { inOneRead, listBalances, walkLines } from "~/database/reads";

import type { Check, Mismatch } from "./types";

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
  return inOneRead(db, (): Check => {
    const users = listBalances(db);

    const running = new Map<number, Running>(
      users.map((user) => [
        user.id,
        { user, fromHistory: 0, position: 0, lastAfter: 0, firstBadLine: null },
      ]),
    );

    // Oldest first within each user. The rows are walked one at a time, so
    // the whole history is never held in memory.
    let count = 0;
    for (const line of walkLines(db)) {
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
}
