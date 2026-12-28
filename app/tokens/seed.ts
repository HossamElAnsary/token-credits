// The data the app starts with: five users.
// There is no sign-up and no screen that adds a user.

import type { Db } from "./db";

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
