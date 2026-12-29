# Instructions for coding agents

A small full-stack app for managing users' token balances: grant, spend, hold, balance and history. What it is and how to run it: [`README.md`](README.md). How it is built, as a map: [`ARCHITECTURE.md`](ARCHITECTURE.md). Why it is built this way: [`NOTES.md`](NOTES.md). What it must do: [`docs/requirements.md`](docs/requirements.md). Read the first three before changing anything.

## Commands

Use **pnpm**, never npm or yarn.

| Command                     | What it does                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `pnpm dev`                  | The dev server, http://localhost:5173                                               |
| `pnpm test`                 | The tests (Vitest)                                                                  |
| `pnpm typecheck`            | Generates the route types, then runs `tsc`                                          |
| `pnpm lint`                 | ESLint, rules in `eslint.config.js`                                                 |
| `pnpm format`               | Prettier rewrites the files; `pnpm format:check` only reports                       |
| `pnpm build` / `pnpm start` | The production build, and serving it                                                |
| `pnpm verify`               | Types, lint, format check, tests and build: **run it before calling a change done** |

One test file: `pnpm test app/tokens/rules.test.ts`.

## The stack, and what is pinned

- **React Router 7.18.8 in framework mode. Not version 8.** The four `react-router` packages are pinned exactly; do not upgrade them. `create-react-router@latest` and most recent examples are version 8.
- **The docs for the installed version ship with the package**: `node_modules/react-router/docs/` (start with `start/framework/`). Read those before using an API; they outrank memory and the website's latest pages. The skill in `.claude/skills/react-router/` (the project's own, MIT, copied from the `v7` branch of `remix-run/react-router`) says which file to read for which task.
- All five `future.v8_*` flags are on in `react-router.config.ts`.
- SQLite through **better-sqlite3 with plain SQL**. No ORM, no query builder, no migration tool. The tables are one file: `app/database/schema.sql`.
- Styling: **Tailwind v4**, as the framework's starter sets it up (`@tailwindcss/vite`, no config file). The design's colours, fonts and sizes are named values in `@theme` in `app/app.css`; use those names, not a raw colour in a class.
- ESLint 10 (flat config, `eslint.config.js`) and Prettier with its defaults; the Tailwind plugin sorts the classes.
- Tests: Vitest, configured in `vitest.config.ts`, kept apart from `vite.config.ts` on purpose so the tests never load the framework's plugin.

## Where things live

Four layers, one folder each, and an import points down only: the screens (`routes/`, `components/`, `ui/`) → `server/` → `tokens/` → `database/`. The picture, and the path of a spend, are in [`ARCHITECTURE.md`](ARCHITECTURE.md).

```
app/tokens/      the token rules, as decisions: plain functions, no framework, no SQL
  checks.ts      what a valid amount, key, note, id and page number are (pure; the
                 browser may import it)
  rules.ts       grant() and spend(), as decisions; the steps they take are in
                 database/writes.ts
  holds.ts       hold(), settle() and release(): tokens set aside now, charged later
  reconcile.ts   checkBalances(): do the kept balances match the history; reads only
  types.ts       what the rules are asked and what they answer
app/database/    the data: every SQL statement is here; plain too, no framework in it
  schema.sql     three tables and the database's own seven rules
  open.ts        open(): the connection and its settings
  writes.ts      the steps of one write: inOneWrite(), the key, the balance, the held
                 tokens, a hold; writeLine() is the only place a balance changes
  reads.ts       balances, histories, open holds, one page of a table
  seed.ts        the five users and their sample lines, written through the token rules
                 (the one file here that imports from app/tokens/)
  types.ts       the shapes of the data: a line, a page, a hold; the browser's code
                 may import these types, and nothing else from this folder
app/routes/      one file per screen: loader, action, component; check.ts has no screen,
                 it answers "Run the check"; changes.ts has none either, it is the line
                 (server-sent events) on which every open page hears "changed"
app/components/  parts shared by the screens; each carries its own Tailwind classes
app/ui/          format.ts (numbers on a screen), answer.ts (status, waiting, words),
                 check.ts (the words of the check's result), optimistic.ts (the balance
                 the page expects while a request is on its way; a guess, never a rule),
                 intent.ts (what the admin decided, as the form fields that carry it),
                 live-updates.ts (the page's end of the line: on "changed" it reads its
                 data again; the line carries no data)
app/server/      between a screen and the rules; ".server" keeps a file out of the browser
  db.server.ts          the app's one database connection
  requests.server.ts    from the form a page sends to the token rule it names
  rate-limit.server.ts  the hosted demo's limit on grants and spends per address
  changes.server.ts     who is listening for "changed"; the action announces after a
                        grant or a spend was written. In memory: one copy of the server
app/app.css      Tailwind and the design's values in @theme
app/root.tsx     the shell around every screen
design/          the approved look, as plain HTML pages with every value inline
docs/            requirements.md: what the app must do, and where each point is met;
                 checked-by-hand.md: what was tried in a browser and on the demo, and what it found
Dockerfile, fly.toml  the hosted demo: the image, and the host's settings (one machine, one disk).
                 The demo's host is also listed in react-router.config.ts (allowedActionOrigins):
                 without it the framework refuses every grant and spend sent from a browser there
.github/workflows/verify.yml  GitHub runs pnpm verify after every push to main and on every pull
                 request; it only reports, it deploys nothing and holds no secret
```

## Rules that must hold

1. **Imports point down: screens → `app/server/` → `app/tokens/` → `app/database/`.** `app/tokens/` and `app/database/` import nothing from `react-router`, `react` or a layer above them. A route's action hands the form to a token rule (`runRequest()` in `app/server/requests.server.ts` picks it) and shows the outcome. No token rule is written in a route.
2. **A balance changes only inside `writeLine()` in `app/database/writes.ts`**, called inside one write transaction (`inOneWrite()`, opened with `.immediate()`). No SQL and no transaction outside `app/database/`, and only `app/tokens/` calls `database/writes.ts`: every write goes through a rule. Do not write to `users.balance` or to `transactions` anywhere else. A hold changes no balance: it lowers the free tokens (the balance minus the open holds), and only its settle charges, through `writeLine()`.
3. **History lines are only added.** Never update or delete a row of `transactions`; two triggers in `schema.sql` refuse it. The check in `reconcile.ts` reports a difference and repairs nothing.
4. **The idempotency key never reaches a screen**, and no loader returns it.
5. **Tests first for anything in `app/tokens/` and `app/database/`**: write the test, watch it fail, then write the code. Tests use a real SQLite database (`open(":memory:")`), never a mock of it.
6. Amounts are whole numbers from 1 to 1,000,000; a note is at most 60 characters; a table page is 10 rows. The limits are constants in `checks.ts` and `reads.ts`.

## Style

- TypeScript, strict. No `any`; no type assertion that hides a real mismatch.
- A file in `app/` is at most 300 lines, tests excepted. The linter checks it, and checks the layers of rules 1 and 2 above.
- A helper or a component is extracted when the same thing appears a second time, not before. No abstraction with one user. The one exception: a SQL statement is a named function in `app/database/` even with one caller, because that is where SQL lives.
- A long list of Tailwind classes lives inside a small component in `app/components/`, not repeated across screens.
- Comments say why, in plain words. The owner must be able to explain every line.
- Words on a screen are copied from `design/` exactly. Numbers are grouped (`1,000,000`) and a minus is `−` (U+2212).
- The look follows a company's public site; its logo and its name must never appear in the app, the code or a commit message.
- Conventional Commits (`feat(tokens): …`, `fix(ui): …`, `docs: …`), small, one concern each.
- No new dependency without asking the owner first.
