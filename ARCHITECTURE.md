# Architecture

How the app is built, as a map. Why it is built this way is in [`NOTES.md`](NOTES.md); what it must do is in [`docs/requirements.md`](docs/requirements.md).

## In one picture

One app, four layers, one folder each. An import points down, never up.

```mermaid
flowchart TB
  R["<b>1. Screens</b><br/>app/routes, app/components, app/ui<br/>a route: loader, action, component"]
  Q["<b>2. Request handling</b><br/>app/server<br/>from the form to the rule it names"]
  T["<b>3. The rules</b> (no SQL)<br/>app/tokens<br/>grant, spend, hold, settle, release, the check"]
  subgraph L4["4. The data (all SQL): app/database"]
    W["writes: the steps<br/>of one write"]
    D["reads: the pages<br/>a screen shows"]
    S[("The SQLite file")]
  end
  R -- "a write" --> Q
  Q --> T
  T --> W
  W --> S
  R -. "a read" .-> D
  D --> S
```

**Every write goes through the rules.** A grant, a spend, a hold, a settle and a release each pass all four layers.

**A read goes straight to the data.** A loader calls `database/reads` itself: showing a list has no rule to pass, and a layer of functions that only hand a call on would add nothing.

## The folders

| Folder            | Layer            | What is in it                                                                                                                                                              |
| ----------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/routes/`     | Screens          | One file per screen: its loader (read), its action (write) and its component. `check.ts` and `changes.ts` have no screen: the check's answer, and the live line.           |
| `app/components/` | Screens          | The parts the screens share. Each carries its own Tailwind classes.                                                                                                        |
| `app/ui/`         | Screens          | The page's logic without markup: the words and status of an answer, number format, the balance the page expects while it waits, the page's end of the live line.           |
| `app/server/`     | Request handling | What stands between a screen and the rules: the one database connection, the form-to-rule step, the rate limiter, who is listening for "changed". Never sent to a browser. |
| `app/tokens/`     | The rules        | The decisions, as plain functions: is the request well made, was this key used, are there enough free tokens. No SQL and no framework.                                     |
| `app/database/`   | The data         | Every SQL statement: the tables and the database's own rules (`schema.sql`), opening the file, the steps of one write, the reads, the sample data.                         |

Each of the two lower layers has a `types.ts`: the shapes that cross a layer. A screen may import those types, and the pure checks in `tokens/checks.ts`; it imports nothing else from below except through a loader or an action.

Tests sit beside the file they test.

## How a spend travels

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as routes/user.tsx<br/>the action
  participant Q as server/<br/>requests.server
  participant T as tokens/rules<br/>spend
  participant W as database/<br/>writes
  participant O as Every other<br/>open page
  B->>A: the form: kind,<br/>amount and key
  A->>A: secondsToWait: is this<br/>address under the limit
  A->>Q: runRequest
  Q->>T: spend
  T->>W: inOneWrite: one write<br/>transaction opens
  W-->>T: findKey: was this<br/>key used before
  W-->>T: balanceOf and heldOf
  Note over T: Rule one: the amount is at most<br/>the balance minus what is held,<br/>or the spend is refused
  T->>W: writeLine: the history line<br/>and the new balance together
  T-->>A: the outcome: done, refused, invalid or busy
  A->>O: announce, only when something was written
  A-->>B: the outcome with<br/>its HTTP status
  O->>O: read their<br/>data again
```

The whole of "was this key used, is there enough, write" happens inside one write transaction, and SQLite lets one be open at a time. That is what holds both rules when two requests arrive together. The rule decides the order of the steps; `database/writes.ts` holds the steps.

A hold, a settle and a release take the same path through `tokens/holds.ts`. Only a settle charges, and it does so through the same `writeLine`.

## How a page reads

A loader in `app/routes/` calls `database/reads` with the page number from the address and returns one page of rows. After every answer to a write, and whenever the live line says "changed", the page runs its loader again. The line itself carries no data.

## Rules that hold, and what refuses a breach

| Rule                                                                                 | Refused by                                                                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| The rules and the data import nothing from a layer above them, and know no framework | The linter (`eslint.config.js`)                                                                  |
| No SQL and no transaction outside `app/database/`                                    | The linter                                                                                       |
| A balance changes in one place, `writeLine`, inside one write                        | `writeLine` itself (it throws outside a transaction), and the linter's rule above                |
| A balance is never below zero, nor below what is held                                | The rules first; the database as a net (`CHECK`, a trigger)                                      |
| A key exists once per user                                                           | The rules first; the database as a net (`UNIQUE`)                                                |
| A history line is only added                                                         | The database (two triggers)                                                                      |
| A hold is closed once and never deleted                                              | The rules first; the database as a net (two triggers)                                            |
| The key never reaches a screen                                                       | The reads leave it out; a test checks the history lines                                          |
| The balances match the history                                                       | Not refused, reported: "Run the check" (`tokens/reconcile.ts`) compares them and repairs nothing |
| A file stays under 300 lines; no `any`                                               | The linter and TypeScript                                                                        |

All of it runs in `pnpm verify`, and GitHub runs that after every push (`.github/workflows/verify.yml`).

## Left out on purpose

- **Interfaces or classes around the database.** There is one database, and the tests use a real SQLite, never a stand-in. A second implementation would be the reason to add one.
- **An ORM or a query builder.** The statements are few and the two rules depend on exactly what they do; plain SQL shows it.
- **Feature folders.** The app has one subject. A second subject would get its own folder beside `tokens/`.
- **Global `types/`, `constants/` and `utils/` folders.** A type or a limit lives in the layer that owns it, so what changes together stays together.
- **One exception to "down only":** `database/seed.ts` writes its sample lines through `grant` and `spend`, so the sample data obeys the rules like every later line.

## Where a change goes

- **A new rule** (say, a hold that expires): the decision in `app/tokens/`, with its test first; a new statement, if it needs one, in `app/database/writes.ts`.
- **A new read for a screen:** a function in `app/database/reads.ts`, called from the loader.
- **A new screen:** a file in `app/routes/` and a line in `app/routes.ts`; shared parts go to `app/components/`.
- **A new kind of request from a form:** one more case in `app/server/requests.server.ts`.
