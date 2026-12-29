# Token credits

A small full-stack app for managing users' token balances: grant tokens to a user, spend a user's tokens, and see the balance and the transaction history. It behaves like a credits system: a user can never spend more than they have, and the same spend is never charged twice. A button on the Transactions screen checks that every balance still matches its history. On a grant or a spend the balance changes at once, in grey, and the server's answer confirms it or takes it back.

One project: React Router 7 in framework mode (React on the screen, loaders and actions on Node.js) with SQLite. The decisions and their reasons are in [`NOTES.md`](NOTES.md).

The look follows the public site of the company this was written for. Its logo and its name were left out on purpose.

## Run it

You need Node.js 22 or later and pnpm (`corepack enable` gives you the version this project names).

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

The first start makes the database file `data/tokens.db`. To start again from nothing, stop the server and delete the `data/` folder.

## Other commands

```bash
pnpm test       # the tests
pnpm typecheck  # types
pnpm lint       # ESLint
pnpm format     # Prettier rewrites the files
pnpm build      # the production build
pnpm start      # serve the production build on http://localhost:3000
pnpm verify     # types, lint, format check, tests and build in one go
```

## Where things are

```
app/tokens/      the token rules and the check: plain TypeScript and SQL, no framework inside
app/routes/      one file per screen: users, one user, transactions
app/components/  the parts the screens share: table, pager, message, confirmation
app/lib/         small helpers: number format, what the page does with an answer,
                 the balance it expects while waiting
app/app.css      the design's colours, typefaces and sizes, as Tailwind theme values
design/          the approved look, as plain HTML pages
```
