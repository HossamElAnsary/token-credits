# Token credits

A small full-stack app for managing users' token balances: grant tokens to a user, spend a user's tokens, and see the balance and the transaction history. It behaves like a credits system: a user can never spend more than they have, and the same spend is never charged twice. Tokens can also be held: set aside now, and later settled (charged, all or a part) or released. A button on the Transactions screen checks that every balance still matches its history. On a grant or a spend the balance changes at once, in grey, and the server's answer confirms it or takes it back. Every open page follows the changes made in any other browser, without a reload.

One project: React Router 7 in framework mode (React on the screen, loaders and actions on Node.js) with SQLite. The decisions and their reasons are in [`NOTES.md`](NOTES.md).

The look follows the public site of the company this was written for. Its logo and its name were left out on purpose.

## The hosted demo

**https://token-credits-demo.fly.dev**

It is public and has no login, so anyone with the link can grant and spend; the data is whatever the last visitors left. One address may send 30 grants and spends a minute. The machine sleeps when nobody visits, and on the host's trial plan it is also shut down every five minutes; the next visit starts it again, which takes about five seconds. Nothing is lost: the data is on a disk.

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

## Run it in Docker

```bash
docker build -t token-credits .
docker run -p 3000:3000 -v token-credits-data:/data -e DATABASE_PATH=/data/tokens.db token-credits
```

## Deploy it (Fly.io)

The demo runs on Fly.io from the `Dockerfile` and `fly.toml` in this folder: one small machine, and one disk for the SQLite file. With an account and the `fly` tool, under an app name of your own:

1. Put your app's name in `fly.toml` (`app`) and in `react-router.config.ts` (`allowedActionOrigins`, as `your-name.fly.dev`). Without the second one, the framework refuses every grant and spend sent from a browser.
2. Create the app and its disk, and deploy:

```bash
fly apps create your-name
fly volumes create data --region fra --size 1 --app your-name
fly deploy --ha=false   # one machine: the SQLite file is on one disk
```

To start the demo again from the five sample users, delete the database file and restart (the file is made and seeded at the next start):

```bash
fly ssh console -C "sh -c 'rm -f /data/tokens.db /data/tokens.db-wal /data/tokens.db-shm'"
fly apps restart
```

## Where things are

```
app/tokens/      the token rules, holds and the check: plain TypeScript and SQL, no framework inside
app/database/    the tables, opening the file, the reads for the screens, the sample data
app/routes/      one file per screen: users, one user, transactions; changes.ts is the
                 line every open page listens on for "something changed"
app/components/  the parts the screens share: table, pager, message, confirmation, the open holds
app/ui/          the page's logic without markup: number format, what the page does with an answer,
                 the balance it expects while waiting, the page's end of the live line
app/app.css      the design's colours, typefaces and sizes, as Tailwind theme values
design/          the approved look, as plain HTML pages
```
