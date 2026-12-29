import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import Database from "better-sqlite3";

// "?raw" hands us the file's text, so the built server carries the tables with it.
import schema from "./schema.sql?raw";

export type Db = Database.Database;

/** How long a write waits for its turn before the database answers "busy". */
export const WRITE_WAIT_MS = 5_000;

/**
 * Opens the SQLite file (or ":memory:") and makes sure the tables exist.
 * SQLite lets one write transaction be open at a time; `waitMs` is how long
 * another write waits for it.
 */
export function open(path: string, options: { waitMs?: number } = {}): Db {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }

  const db = new Database(path, { timeout: options.waitMs ?? WRITE_WAIT_MS });
  // Readers do not block the writer, and the writer does not block readers.
  db.pragma("journal_mode = WAL");
  // SQLite checks "REFERENCES users (id)" only when this is switched on.
  db.pragma("foreign_keys = ON");
  // "INSERT OR REPLACE" removes a row without telling the rule against
  // deleting a history line, unless this is switched on.
  db.pragma("recursive_triggers = ON");
  db.exec(schema);
  return db;
}
