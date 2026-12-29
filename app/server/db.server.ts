// The app's one database connection. The ".server" in the name keeps this
// file, and the database driver behind it, out of the browser's bundle.

import { type Db, open } from "~/database/open";
import { seedIfEmpty } from "~/database/seed";

// The dev server loads this file again after every edit. Keeping the
// connection on globalThis means a reload reuses it instead of opening the
// file once more.
const keep = globalThis as typeof globalThis & { tokensDb?: Db };

function start(): Db {
  const db = open(process.env.DATABASE_PATH ?? "data/tokens.db");
  seedIfEmpty(db);
  return db;
}

export const db: Db = (keep.tokensDb ??= start());
