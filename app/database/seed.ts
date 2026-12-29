// The data the app starts with: five users and a few lines of history.
// There is no sign-up and no screen that adds a user.

import type { Db } from "./open";
import { grant, spend } from "~/tokens/rules";
import type { Outcome } from "~/tokens/types";

const NAMES = ["Sara", "Omar", "Lina", "Youssef", "Nour"];

/** The five users, each with no tokens. */
export function seedUsers(db: Db): void {
  const add = db.prepare(
    "INSERT INTO users (id, name, balance) VALUES (?, ?, 0)",
  );
  db.transaction(() => {
    NAMES.forEach((name, index) => add.run(index + 1, name));
  })();
}

const SAMPLE_DAY = "2026-12-28";

// [who, grant or spend, amount, note, time of day (UTC)]
const SAMPLE_LINES = [
  ["Youssef", grant, 300, "Annual plan", "09:05"],
  ["Omar", grant, 40, "Top-up", "09:40"],
  ["Sara", grant, 100, "Welcome bonus", "10:02"],
  ["Sara", spend, 30, "Image generation", "10:15"],
  ["Nour", grant, 20, "Welcome bonus", "10:30"],
  ["Youssef", spend, 50, "Video render", "10:48"],
  ["Nour", spend, 5, "Document summary", "11:12"],
] as const;

/**
 * Seven sample lines, written through the token rules themselves, so the seeded
 * balances and history obey the same rules as everything written later.
 * Afterwards: Sara 70, Omar 40, Lina 0, Youssef 250, Nour 15.
 */
export function seedSampleLines(db: Db): void {
  SAMPLE_LINES.forEach(([name, action, amount, note, time], index) => {
    const outcome: Outcome = action(
      db,
      {
        userId: NAMES.indexOf(name) + 1,
        amount,
        key: `seed-${String(index + 1).padStart(4, "0")}`,
        note,
      },
      new Date(`${SAMPLE_DAY}T${time}:00.000Z`),
    );
    if (outcome.status !== "done") {
      throw new Error(
        `Seeding failed at line ${index + 1}: ${JSON.stringify(outcome)}`,
      );
    }
  });
}

/** Seeds a new database once. A database that already has users is left as it is. */
export function seedIfEmpty(db: Db): void {
  // One write transaction around all of it: a start that is interrupted half-way
  // leaves nothing behind, and the next start seeds from the beginning.
  db.transaction(() => {
    const { users } = db
      .prepare("SELECT count(*) AS users FROM users")
      .get() as { users: number };
    if (users > 0) return;

    seedUsers(db);
    seedSampleLines(db);
  }).immediate();
}
