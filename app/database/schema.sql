-- Everything the app keeps: three tables.
-- Both of the app's rules are also rules of the database itself (nets 1 and 2),
-- so they hold even if the code above it were wrong. Nets 3 and 4 guard the
-- history. The holds, with their own three nets, are at the end.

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
  -- Net 2: a key exists once per user among the history lines. That a key is
  -- not used for a line and for a hold as well is checked by the code
  -- (findKey in writes.ts), before anything is written.
  UNIQUE (user_id, idempotency_key)
) STRICT;

-- One user's history, newest first, without sorting.
CREATE INDEX IF NOT EXISTS transactions_by_user ON transactions (user_id, id);

-- Nets 3 and 4: a history line is never changed and never deleted. The code
-- has no statement that does either; these stop a mistake, or a hand, that
-- tries. A line that is wrong is put right by a new line.
CREATE TRIGGER IF NOT EXISTS transactions_are_not_changed
BEFORE UPDATE ON transactions
BEGIN
  SELECT RAISE(ABORT, 'history lines are only added: a line cannot be changed');
END;

CREATE TRIGGER IF NOT EXISTS transactions_are_not_deleted
BEFORE DELETE ON transactions
BEGIN
  SELECT RAISE(ABORT, 'history lines are only added: a line cannot be deleted');
END;

-- One row per hold: tokens set aside for a user, to be charged later (settled)
-- or given back (released). A hold does not change the balance and is not a
-- history line. The tokens a user can spend or hold are the balance minus the
-- open holds.
CREATE TABLE IF NOT EXISTS holds (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users (id),
  amount          INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000000),
  -- open: set aside. settled: charged, all or a part of it; the rest is free
  -- again. released: all of it is free again.
  state           TEXT    NOT NULL CHECK (state IN ('open', 'settled', 'released')),
  -- The key of the request that placed the hold.
  idempotency_key TEXT    NOT NULL,
  -- The key of the request that settled or released it. A settle writes one
  -- spend line, and that line carries this same key: it is how the two belong
  -- together.
  closing_key     TEXT,
  -- What the tokens are held for. May be empty.
  note            TEXT,
  -- ISO 8601, UTC, set by the server.
  created_at      TEXT    NOT NULL,
  closed_at       TEXT,
  UNIQUE (user_id, idempotency_key),
  UNIQUE (user_id, closing_key),
  -- A hold is open exactly as long as nothing has closed it.
  CHECK ((state = 'open') = (closing_key IS NULL))
) STRICT;

-- One user's open holds, without reading the closed ones.
CREATE INDEX IF NOT EXISTS open_holds_by_user ON holds (user_id, id) WHERE state = 'open';

-- Nets 5 and 6: rule one in its new form, "never spend or hold more than is
-- free", from both sides. A new hold must fit into what the balance still
-- covers, and a balance never goes below the open holds.
CREATE TRIGGER IF NOT EXISTS holds_fit_the_balance
BEFORE INSERT ON holds
BEGIN
  SELECT RAISE(ABORT, 'the open holds cannot be more than the balance')
   WHERE NEW.state = 'open'
     AND NEW.amount + (SELECT coalesce(sum(amount), 0) FROM holds
                        WHERE user_id = NEW.user_id AND state = 'open')
         > (SELECT balance FROM users WHERE id = NEW.user_id);
END;

CREATE TRIGGER IF NOT EXISTS balance_covers_the_holds
BEFORE UPDATE OF balance ON users
BEGIN
  -- With no open holds the sum is NULL and nothing is raised here: net 1
  -- still answers for a balance below zero.
  SELECT RAISE(ABORT, 'the balance cannot go below the held tokens')
   WHERE NEW.balance < (SELECT sum(amount) FROM holds
                         WHERE user_id = NEW.id AND state = 'open');
END;

-- Net 7: a hold is closed once and never opened again, its amount and its
-- user never change, and it is never deleted. Otherwise a change to a hold
-- could go around nets 5 and 6, and a deleted hold would take its keys with it.
-- Replacing a hold (INSERT OR REPLACE) is a delete underneath.
CREATE TRIGGER IF NOT EXISTS holds_are_closed_once
BEFORE UPDATE ON holds
BEGIN
  SELECT RAISE(ABORT, 'a hold is closed once, and its amount and user never change')
   WHERE OLD.state <> 'open' OR NEW.amount <> OLD.amount OR NEW.user_id <> OLD.user_id;
END;

CREATE TRIGGER IF NOT EXISTS holds_are_not_deleted
BEFORE DELETE ON holds
BEGIN
  SELECT RAISE(ABORT, 'a hold is never deleted: it is settled or released');
END;
