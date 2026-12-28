-- Everything the app keeps: two tables.
-- Both of the app's rules are also rules of the database itself (the two "nets"),
-- so they hold even if the code above it were wrong.

CREATE TABLE IF NOT EXISTS users (
  id      INTEGER PRIMARY KEY,
  name    TEXT    NOT NULL,
  -- The tokens the user has now, kept as a number.
  -- Net 1: a balance is never below zero.
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0)
) STRICT;

-- One row per history line: a grant or a charged spend.
-- A refused spend is never a line. Lines are only added.
CREATE TABLE IF NOT EXISTS transactions (
  -- Given by the database, always rising: it is also the order of the lines.
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users (id),
  kind            TEXT    NOT NULL CHECK (kind IN ('grant', 'spend')),
  -- Always above zero; the kind says plus or minus.
  amount          INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000000),
  -- The user's balance right after this line.
  balance_after   INTEGER NOT NULL CHECK (balance_after >= 0),
  -- The key the caller made for this one intent.
  idempotency_key TEXT    NOT NULL,
  -- The reason of a grant, or what a spend was for. May be empty.
  note            TEXT,
  -- ISO 8601, UTC, set by the server.
  created_at      TEXT    NOT NULL,
  -- Net 2: a key exists once per user.
  UNIQUE (user_id, idempotency_key)
) STRICT;

-- One user's history, newest first, without sorting.
CREATE INDEX IF NOT EXISTS transactions_by_user ON transactions (user_id, id);
