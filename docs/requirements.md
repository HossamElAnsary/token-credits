# Requirements

What the app must do, in our own words, and where each point is met. How it is built is in [`ARCHITECTURE.md`](../ARCHITECTURE.md); why, in [`NOTES.md`](../NOTES.md).

The app is a small console for an administrator who manages users' token balances. Tokens are treated like money: every change is recorded, and the records must always explain the balance.

## The two rules

Everything else serves these two.

| #   | Rule                                                                                            | Where it is met                                                                                       | Shown by                                                                                                 |
| --- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | **A user can never spend more than they have**, also when two spends arrive at the same moment. | `spend` in `app/tokens/rules.ts`; the one write transaction, `inOneWrite` in `app/database/writes.ts` | `rules.test.ts`: "rule one: a user can never spend more than they have", "two spends at the same moment" |
| 2   | **The same spend is never charged twice**, also after a double click, a lost answer or a retry. | The idempotency key: `findKey` in `app/database/writes.ts`, made once per decision in the browser     | `rules.test.ts`: "rule two: the same spend is never charged twice"                                       |

The database holds both rules a second time, as nets under the code: a balance below zero and a repeated key are refused by `app/database/schema.sql` itself (`open.test.ts`).

## What the administrator can do

| #   | The app must                                                                               | Where it is met                                               | Shown by                                                                |
| --- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 3   | Grant a whole number of tokens to one user. The balance rises and the history gets a line. | `grant` in `app/tokens/rules.ts`                              | `rules.test.ts`: "grant and spend"                                      |
| 4   | Spend a whole number of a user's tokens. The balance falls and the history gets a line.    | `spend` in `app/tokens/rules.ts`                              | `rules.test.ts`: "grant and spend"                                      |
| 5   | See a user's balance.                                                                      | `getUser` in `app/database/reads.ts`; `app/routes/user.tsx`   | `reads.test.ts`: "one user: the balance and the place among the users"  |
| 6   | See a user's history, and every user's history in one list with a filter by user.          | `listTransactions` in `app/database/reads.ts`; the two routes | `reads.test.ts`: "all transactions…", "the filter by user…"             |
| 7   | Confirm every change before it is sent, with the balance now and after.                    | `app/components/ConfirmDialog.tsx`                            | Checked in a browser (see the notes)                                    |
| 8   | Be told plainly what happened: done, refused, not valid, busy, or no answer.               | `app/ui/answer.ts`                                            | `answer.test.ts`: "the message for each answer uses the design's words" |

## What must always hold

| #   | The app must                                                                                                      | Where it is met                                                       | Shown by                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 9   | Keep a history that explains the balance: its lines add up to it. A line is only added, never changed or removed. | `writeLine` in `app/database/writes.ts`; two triggers in `schema.sql` | `open.test.ts`: "the database refuses changing / deleting / replacing a history line" |
| 10  | Accept only amounts from 1 to 1,000,000, and a note of at most 60 characters.                                     | `app/tokens/checks.ts`                                                | `checks.test.ts`; `rules.test.ts`: "a request that is not well made is refused…"      |
| 11  | Refuse a request without a key, and a key that comes back with another request. What the key first did stays.     | `apply` in `app/tokens/rules.ts`                                      | `rules.test.ts`: "a key that comes back with another amount or another kind…"         |
| 12  | Never show the key on a screen.                                                                                   | `app/database/reads.ts` leaves it out                                 | `reads.test.ts`: "a line never carries the key"                                       |
| 13  | Show a table in pages of 10 rows, however long it is.                                                             | `onePage` in `app/database/reads.ts`                                  | `reads.test.ts`: "a history of 25 lines: page 2 holds lines 11 to 20, newest first"   |

## What was added beyond that

Five optional parts, each built whole.

| #   | The app also                                                                                             | Where it is met                                                                   | Shown by                                                            |
| --- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 14  | Checks on request that every balance matches its history, and names the first line that does not follow. | `checkBalances` in `app/tokens/reconcile.ts`                                      | `reconcile.test.ts`                                                 |
| 15  | Shows the expected balance at once, in grey, and takes it back if the server says otherwise.             | `app/ui/optimistic.ts`                                                            | `optimistic.test.ts`                                                |
| 16  | Runs as a hosted demo, with a limit on writes per address.                                               | `Dockerfile`, `fly.toml`, `app/server/rate-limit.server.ts`                       | `rate-limit.server.test.ts`                                         |
| 17  | Updates every open page when anything changes, in any browser, without a reload.                         | `app/server/changes.server.ts`, `app/routes/changes.ts`, `app/ui/live-updates.ts` | `changes.server.test.ts`, `changes.test.ts`, `live-updates.test.ts` |
| 18  | Holds tokens: sets them aside now, and later charges all or a part of them, or releases them.            | `app/tokens/holds.ts`                                                             | `holds.test.ts`                                                     |

## What the app does not do

- **No sign-up, login or roles.** Whoever opens the app is the administrator. Anything real needs a login and a record of who did what.
- **No real payments and no prices.** Buying happens elsewhere and would reach this app as a grant.
- **No screen that adds, changes or removes a user.** The app starts with five sample users.
- **No action on several users at once.**
- **No expiry**, of tokens or of holds.
- **No record of refusals.** The history holds what changed a balance, and nothing else.
- **One copy of the server.** SQLite on one disk; what a larger setup would need is in the notes under "Under heavier use".
