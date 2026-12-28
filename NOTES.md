# Notes

The decisions behind this app, why they were made, what they cost, how the app holds up under heavier use, and what more time would add. How to run it is in [`README.md`](README.md).

## Assumptions

The task leaves these open; each is an assumption, not a requirement.

- **One admin, no login.** Whoever opens the app is the admin. The five users are seeded; no screen adds, changes or removes a user.
- **The admin stands in for two other systems.** In a real product the admin would rarely spend a user's tokens: the product does, when the user consumes something. The Spend button stands in for that service, and the Grant button for a purchase. The spend request with its key is the part that would be the same in the real product.
- **Buying happens elsewhere.** A purchase reaches this app as a grant, so the app has no prices.
- **Tokens are whole numbers and do not expire.** One grant or one spend is 1 to 1,000,000. The upper limit guards against a typing mistake; any figure would do.

## The main decisions

### One full-stack app: React Router 7 in framework mode

The screens are React; loaders and actions run on Node.js; there is no separate backend project. For an app of three screens a second project would add a network boundary and a second build with nothing gained.

It is version 7, the version the task names, and not 8, which came out in June 2026. Version 7 is still supported, and its five `future.v8_*` switches are all on, so a later move to 8 is small.

**The token rules know nothing about the framework.** They live in [`app/tokens/`](app/tokens/): plain functions that take a database connection and a request, and return an outcome. A route's action reads the form, calls `grant` or `spend`, and shows what came back. This is why the rules can be tested without starting a server, and it is the part to read first.

### SQLite

No database server to install, on a laptop or on a host: `pnpm install && pnpm dev` is the whole set-up. The two rules do not depend on the engine: SQLite has transactions, a rule that a number is never below zero, and a rule that a pair of values exists once.

It is used through better-sqlite3 with plain SQL. The tables are one file, [`app/tokens/schema.sql`](app/tokens/schema.sql), so the rules of the database can be read as SQL, and the one call that matters most, "open this transaction for writing at once", is a documented call of that library.

### The data: a kept balance, and a history that is only added to

Two tables. `users` keeps the balance as a number. `transactions` keeps one row per history line (a grant or a charged spend), and every line also holds the balance right after it.

- The balance is **kept**, not added up from the history on every read. Only a number that exists can be guarded by the database, and reading it is one row.
- A line is **only added**, never changed or deleted. A mistake is put right by a new line, so the history always explains the balance.
- The price of keeping the number: it and the history could disagree, through a fault in the code or a change made by hand in the file. Checking that they agree is what "reconciliation" means here.

### Rule one: a user can never spend more than they have

Every grant and every spend is **one write transaction**, opened as a write transaction from its first step (`BEGIN IMMEDIATE`). Inside it, in this order: is this key already recorded for this user; is the balance enough; write the history line; write the new balance. All of it is saved, or none of it.

SQLite lets only one write transaction be open at a time, in the whole database. So when two spends arrive together, the second waits, and reads the balance only after the first has finished. With 70 tokens, a spend of 50 and a spend of 40 can never both see "70 is enough".

Opened the ordinary way (deferred), a transaction that reads first and writes later is still safe from overspending, but it fails with a "busy" error whenever another write got in between, instead of waiting for its turn.

### Rule two: the same spend is never charged twice

Every spend carries an **idempotency key**, and the server charges a key once.

- **The caller makes the key, one per intent.** The browser makes it when the confirmation opens; every attempt to deliver that intent (the first send, a double click, a retry after a lost answer) carries the same key. A key made by the server and returned in the answer would be lost in exactly the case it is for: the lost answer.
- **A second attempt gets the first answer again**: the same result and the balance right after that spend, even if the balance has changed since. Nothing is written twice. The answer is rebuilt from the history line, which holds the key and the balance after.
- **A refusal is not kept.** A spend refused for lack of tokens leaves no line and no record, so the same key, sent again after a grant, is checked again and can be charged, once. Keeping every refusal, so that a key always gets the same answer, needs a second table; it is listed under "with more time".
- **A misused key is refused.** No key, or a malformed one: refused, nothing happens. A key that comes back with another amount or another kind: refused, and the first line stays. Treating it as a repeat would hide a mistake of the caller.
- **A key is unique per user**, not across all users.
- **A grant carries a key too.** This goes beyond the task's wording, which names only spends. A grant sent twice creates tokens from nothing, and only a key tells a double click from two grants of 100 made on purpose.
- The rule is **written by hand**: a few lines inside the transaction. The libraries found for it are middleware for other frameworks.

### Two nets in the database itself

Both rules are also rules of the database, so they hold even if the code above them were wrong:

- `CHECK (balance >= 0)`: a balance is never below zero.
- `UNIQUE (user_id, idempotency_key)`: a key exists once per user.

In normal running neither is ever triggered: the transaction checks first. If one is, it is a fault in the code, and the error is not swallowed.

## The tests

The tests cover the token rules, not the screens. The app has no buttons that play the awkward cases (send it twice, lose the answer, two spends at once), because a real credits system has none; the tests are where those cases can be seen.

One test uses two connections to the same database file. It shows the mechanism rule one rests on: while one write is open, the other waits its limit and writes nothing; once they take turns, the second reads the balance the first one left and is refused. What one thread cannot show is two spends at the very same instant; that part is SQLite's own guarantee of a single writer.

## Under heavier use

The limits are described; no figure is given, because nothing was measured.

- **One write at a time, for all users.** A grant for one user waits for a spend of another. A write waits at most 5 seconds for its turn, then the server answers "busy" and nothing was written; the key makes trying again safe.
- **One machine.** The data is one file on one disk, and the app is one copy of the server.
- **Reads stay cheap.** The tables are shown in pages of 10, cut by the database, so a page reads a fixed number of rows however long the history grows. Readers do not wait for the writer (write-ahead logging).
- **The next step** is PostgreSQL with a lock on one user's row, so that two users never wait for each other and the server can run as several copies. The token rules would keep their shape: the same four steps inside one transaction.
