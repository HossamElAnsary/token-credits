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

### Four layers by folder, and all SQL in one of them

The screens (`app/routes/`, `app/components/`, `app/ui/`), request handling (`app/server/`), the rules (`app/tokens/`) and the data (`app/database/`) are a folder each, and an import points down only. The picture is in [`ARCHITECTURE.md`](ARCHITECTURE.md).

- **The rules hold no SQL.** `grant`, `spend` and the holds read as decisions: was this key used, how much is free, refuse or write. The statements they run are small named steps in `app/database/writes.ts`. The rule still decides the order of the steps, and still opens the one write transaction around them.
- **The linter holds the layers**, not a habit. SQL or a transaction outside `app/database/` is an error; so is an import that points up, and a call of the write steps from anywhere but the rules. Each of these was tried once by breaking it on purpose.
- **Reads skip the rules.** A loader calls `app/database/reads.ts` itself. A read has no rule to pass, and functions that only hand a call on would be a layer for its own sake.
- **No interface around the database.** The rules call the write steps as plain functions. There is one database and the tests run on a real SQLite; a second implementation would be the reason for an interface, and there is none.
- **It started as one folder.** The first version kept each rule and its SQL in one file, which reads from top to bottom in one place. It was changed when that folder held rules, SQL, the tables and the sample data side by side and no name said which was which. The move changed no behaviour: the steps that carry the two rules were moved word for word, and a fixed list of 38 requests, covering every answer the app gives, got the same answers before and after.
- **What it costs.** A spend is now read across two files. And a few steps in `writes.ts` have one caller, which this project otherwise avoids; they are there because that is where SQL lives.

### SQLite

No database server to install, on a laptop or on a host: `pnpm install && pnpm dev` is the whole set-up. The two rules do not depend on the engine: SQLite has transactions, a rule that a number is never below zero, and a rule that a pair of values exists once.

It is used through better-sqlite3 with plain SQL. The tables are one file, [`app/database/schema.sql`](app/database/schema.sql), so the rules of the database can be read as SQL, and the one call that matters most, "open this transaction for writing at once", is a documented call of that library.

### The data: a kept balance, and a history that is only added to

Two tables. `users` keeps the balance as a number. `transactions` keeps one row per history line (a grant or a charged spend), and every line also holds the balance right after it.

- The balance is **kept**, not added up from the history on every read. Only a number that exists can be guarded by the database, and reading it is one row.
- A line is **only added**, never changed or deleted. A mistake is put right by a new line, so the history always explains the balance.
- The price of keeping the number: it and the history could disagree, through a fault in the code or a change made by hand in the file. Checking that they agree is what "reconciliation" means here; the check is described below.

### Rule one: a user can never spend more than they have

Every grant and every spend is **one write transaction**, opened as a write transaction from its first step (`BEGIN IMMEDIATE`). Inside it, in this order: is this key already recorded for this user; is the balance enough; write the history line; write the new balance. All of it is saved, or none of it.

SQLite lets only one write transaction be open at a time, in the whole database. So when two spends arrive together, the second waits, and reads the balance only after the first has finished. With 70 tokens, a spend of 50 and a spend of 40 can never both see "70 is enough".

As this app runs today (one server process, one connection, and a database driver that does one thing at a time), two requests never truly overlap: each grant or spend finishes before the next one starts. The write lock is what keeps the rule true the moment that changes: a second copy of the server, a script, or a background job writing to the same file.

Opened the ordinary way (deferred), a transaction that reads first and writes later is still safe from overspending, but it fails with a "busy" error whenever another write got in between, instead of waiting for its turn.

Holds, described further down, change the rule's words and nothing else about it: "more than they have" becomes "more than they have free".

### Rule two: the same spend is never charged twice

Every spend carries an **idempotency key**, and the server charges a key once.

- **The caller makes the key, one per intent.** The browser makes it when the confirmation opens; every attempt to deliver that intent (the first send, a double click, a retry after a lost answer) carries the same key. A key made by the server and returned in the answer would be lost in exactly the case it is for: the lost answer.
- **A second attempt gets the first answer again**: the same result and the balance right after that spend, even if the balance has changed since. Nothing is written twice. The answer is rebuilt from the history line, which holds the key and the balance after.
- **A refusal is not kept.** A spend refused for lack of tokens leaves no line and no record, so the same key, sent again after a grant, is checked again and can be charged, once. Keeping every refusal, so that a key always gets the same answer, needs a second table; it is listed under "with more time".
- **A misused key is refused.** No key, or a malformed one: refused, nothing happens. A key that comes back with another amount or another kind: refused, and the first line stays. Treating it as a repeat would hide a mistake of the caller.
- **A key is unique per user**, not across all users.
- **A grant carries a key too.** This goes beyond the task's wording, which names only spends. A grant sent twice creates tokens from nothing, and only a key tells a double click from two grants of 100 made on purpose.
- The rule is **written by hand**: a few lines inside the transaction. The libraries found for it are middleware for other frameworks.

### Four nets in the database itself

Both rules are also rules of the database, so they hold even if the code above them were wrong:

- `CHECK (balance >= 0)`: a balance is never below zero.
- `UNIQUE (user_id, idempotency_key)`: a key exists once per user.

Two more guard the history. "Lines are only added" was a promise of the code; now the database refuses the opposite:

- a trigger refuses **changing** a history line;
- a trigger refuses **deleting** one. Replacing a line (`INSERT OR REPLACE`) is a delete underneath, and SQLite tells the trigger about it only with `recursive_triggers` switched on, so `open()` switches it on. A test found that.

In normal running none of the four is ever triggered: the transaction checks first, and the code never changes a line. If one is, it is a fault in the code, and the error is not swallowed.

What the nets do not cover: someone who opens the file with another tool can remove a trigger, or change a kept balance to any number that is not below zero. That is what the check is for.

### Reconciliation: do the balances match the history?

The Transactions screen has a button, "Run the check". The check reads every user and every history line, all of them and never one page, inside one read, so it sees one moment of the data. For each user it asks two things:

1. **The total.** Grants minus spends must equal the kept balance.
2. **Line by line.** Each line's "balance after" must follow from the line before it. Two wrong lines can cancel out in the total; this is what finds them, and it names the first line that does not follow.

It **reports and repairs nothing**. A difference means a fault or a hand edit, and which side is right is a person's decision: the history may be the damaged one. The tests damage a balance and a line by hand and expect the check to fail; a check that was only ever seen passing proves little.

The word has wider meanings, which this app does not need: comparing with a second system (a payment provider's records), and double entry, where every movement has two sides that must add up to zero. Both are under "with more time".

### Holds: tokens set aside now, charged later

A hold reserves tokens before the real amount is known. A job is about to start and 60 tokens are set aside for it; when it ends, the hold is **settled** for what the job really used, or **released** if it used nothing. The admin's three buttons (Hold, Settle, Release) stand in for the product doing this, as Spend does.

- **Rule one changes its words.** A user can never spend, or hold, more than is **free**: the balance minus the open holds. That is all a hold does. It changes no balance and writes no history line; the balance box says "50 held · 20 free".
- **A settle charges at most the amount held**, from 1 up to it, and the rest is free again. So a settle never fails for lack of tokens: what is held could not be spent in between. Allowing more than the hold would bring back a refusal at the worst moment, when the work is already done.
- **Only the charge is history.** A settle writes one ordinary spend line, with the hold's note, through the same function as every other spend. A release writes none. The history still holds only what changed the balance, so it still explains the balance, and the check did not have to change.
- **A hold does not expire.** It stays until it is settled or released. A real system needs an end date, or the tokens stay locked for ever when the caller never comes back; that is under "with more time".
- **The data: a third table, `holds`.** Amount, state (open, settled, released), the key that placed it and the key that closed it. Nothing was added to the two older tables, so a database file from before holds needs no migration: the table is made when the file is opened, and a test opens such a file. How much is held is added up from the open holds when it is needed, not kept as a number: a kept number would be one more thing that can disagree.
- **One write each, with a key each.** Placing, settling and releasing are each one write transaction, opened for writing at once, like a spend: the key first, then the free tokens or the hold's state, then the write.
- **A hold is its own guard against being charged twice:** it is closed once. A second settle with the same key gets the first answer again; with another key it is told the hold is closed (status 409). Seen in two browsers: one released a hold while the other had its settle confirmation open, and the second got "This hold was already released. Nothing was done."
- **A key exists once per user, whatever it was used for.** The key of a hold cannot come back as a spend, and the key of a settle cannot come back as a plain spend of the same amount. The settle's spend line carries the settle's key, and that is also what ties the line to its hold.
- **Three more nets in the database.** A new open hold must fit into what the balance still covers; a balance never goes below the open holds; a hold is closed once, its amount never changes, and it is never deleted. As with the first four, normal running never triggers them.
- **On the page** a hold takes the same path as a spend: a confirmation first, one key per decision, one request at a time, "No answer" with "Try again". The settle's confirmation asks how much to charge. A lost settle was tried in a browser: the page said "No answer", "Try again" said "Done", and the history had one line.
- **What it costs.** Rule one now reads two things, the balance and the open holds, and every part that said "has" had to learn "has free": the refusal's words and the confirmation. And three more requests that each need a key.

### From the page: a confirmation, one key per decision, and "no answer"

- **A confirmation first.** "Spend" and "Grant" send nothing. They check the amount in the browser (the same check the server runs again) and open a confirmation that shows the balance before and after. Only "Confirm" sends.
- **"Confirm" is off when the page can see there are too few tokens** for the spend or the hold. The confirmation says "not enough tokens" and how many the user has. It follows the page's latest numbers: a grant made elsewhere while the confirmation is open turns it on again. The settle's confirmation already stopped a charge above its hold in the browser; a spend and a hold now behave like it. This saves a request that cannot succeed and is not the rule: the server still checks every request, because a page can be out of date and a request can be sent without the page. So "Refused" is now seen on the page only when someone else spent first.
- **The key is made when the confirmation opens**, in the browser (`crypto.randomUUID()`), one per decision. A double click, a lost answer and "Try again" all send that same key, and the server charges a key once. The key is never shown.
- **"No answer" means "the result is not known".** The browser waits 10 seconds. A request that fails and a request that takes longer both become the amber "No answer" message, because in both cases the server may or may not have done the work. "Try again" sends the same request with the same key: if the first one was charged, the server answers from the line it already wrote. This was tried in a browser by letting a spend reach the server and then failing every request: the page said "No answer", "Try again" said "Done", and the history had one line.
- **One request at a time.** While a request is on its way, or ended in "No answer", the two forms wait and the only way on is "Try again". Without that, the admin could press "Spend" again for the same thing, get a second key, and be charged twice if the first request had gone through. A review found exactly this, and it is closed.
- **A refusal is an answer, not an error.** The action returns the outcome with a matching HTTP status (200 done, 409 refused or a hold already closed, 400 a bad amount, key or note, 422 a key used for another request, 404 no such user or hold, 503 busy), and the page shows it as a message.
- **After every answer from the server the page reads its data again.** The framework skips that after a 4xx answer, so the route asks for it (`shouldRevalidate`): a refusal is exactly when the page is out of date, because someone else spent first. The message uses the server's numbers, not the page's. After "No answer" the page does not read again: the network may be down, and a failed read would replace the page, and the key it holds, with the error page. The news may still come a moment later over the live line, described below.
- **Limits.** The page remembers the key only while it is open: a reload while waiting loses it, and the history then shows whether the spend went through. A request that got "No answer" is not cancelled; it may still finish on the server.

### Optimistic UI: the balance changes at once

On "Confirm" the confirmation closes and the balance already shows the number the page expects, in grey, with "Sending…" under it. The grey is the point: the page never shows as certain a number the server has not confirmed.

- **Where the number comes from.** The balance at the moment of "Confirm", with the request that is on its way applied to it (the framework hands the page the form it sent, `fetcher.formData`). It is a guess for the eye; no rule depends on it.
- **"Done":** the page reads its data again and the server's number replaces the grey one. The grey number stays until that read has landed, so the old balance does not come back for a moment in between.
- **Anything else is the rollback.** Refused, busy, not valid: the grey number goes at once and the page shows what the server has. A refusal is rare on the page now, because "Confirm" is off as soon as the page can see too few tokens: a spend from somewhere else has to land between "Confirm" and the server's answer. That is hard to do by hand, so a browser driven by a script did it, holding the page's request back while a second spend went first: the balance showed 20, then a grey 0, then "Refused" and 15. The test "any other answer takes the expected balance back at once" covers the same for every answer.
- **"No answer":** the number goes back too. The page only guesses while a request is on its way; once it has stopped waiting it does not know, and says so with "No answer". "Try again" shows the grey number again, still counted from the balance at "Confirm": if the spend had gone through and the page has learnt of it meanwhile, counting from the balance on the screen would take the spend off twice. A browser run showed exactly that (70, 65, then a grey 60), before this was changed.
- **A spend that has become too large while on its way** shows no number below zero: the kept balance stays until the server's refusal arrives.
- **A grant and a spend only.** A hold, a settle and a release wait for the server's answer; their buttons wait meanwhile.
- The price: for the length of one request the screen shows a number that may be taken back. On a fast server that is a blink. It is worth it when the server is slow, which is when a screen that does nothing feels broken.

### Live updates: every open page follows every change

A grant or a spend made in one browser shows in every other open page, in any browser, without a reload: the balance, the history, the users list, the transactions table.

- **How.** Every open page keeps one line open to the server (`/changes`; server-sent events: an ordinary HTTP answer that does not end, read by the browser's own `EventSource`). After a grant or a spend was written, the action tells every line one word: "changed". The page then reads its data again, through its ordinary loaders.
- **The line carries no data.** What a page shows always comes from one place, its loader, so the line cannot put a wrong number on a screen, and a "changed" too many costs one read. A second attempt with the same key and a refusal write nothing, so they announce nothing.
- **Why server-sent events.** The news goes one way, from the server to the page, and that is all they do. They are plain HTTP, so the framework's own server sends them from a route with no screen, with no new dependency, and the browser connects again by itself after a drop. A WebSocket goes both ways and needs a server of its own next to the framework's. Asking every few seconds is the simplest, but every page would ask all day, and the hosted machine would never sleep.
- **It waits for the page's own request.** While this page's grant or spend is on its way, a "changed" is kept back until the answer is in: a read in the middle would move the balance under the grey number. The page's own write is announced to it too, so after its own grant or spend it reads twice, once for the answer and once for the line. The second read is small and was left in; sparing it would need every line to have a name.
- **A hidden tab closes its line**, and opens it, with one read, when it is looked at again. Over plain HTTP a browser allows about six connections to one server, so a dozen open tabs would block each other (the hosted demo speaks HTTP/2, where that limit does not apply; a local run does not). And the hosted machine may sleep when no page is being looked at.
- **After a gap, one read.** When a line comes back after a drop, the page reads again: a change may have passed in between. A line counts as open only once the server has said so on that line.
- **After a lost answer** the page now learns the truth by itself: the amber "No answer" stays, and the balance and the history under it become what the server has. "Try again" still answers "Done" from the line already written.
- **Stopping the server** needed work. The framework's server stops politely: it waits for every open connection to end, and a line never ends by itself, so with one page open the server did not stop at all. Now, on the stop signal, the server ends every line and refuses new ones (status 503, and it closes the connection); a page asks again every 5 seconds and finds the next server. It took three rounds in a browser. After the first fix the page came straight back to the dying server, read its data, and landed on the error page. After the second the browser kept talking to the old server on a connection it had kept open. Now, with a page open, the server is gone 3 seconds after the signal, and the page shows a change made on the next server, with no reload and no error page.
- **Its limits.** The list of lines is in the server's memory, so this works with one copy of the server. Every "changed" makes every visible page read again, whatever it shows: right for an admin console with a few pages open; for many, the line should say which user changed. A change that falls in the moment between a page's load and its line being open is not seen until the next change or a reload. A change made by another program, or by hand in the file, is not announced at all.

### The rate limiter: 30 grants and spends a minute per address

The hosted demo is public and has no login, so anyone with the link can grant and spend. That is wanted: it is how the two rules can be tried. The limiter keeps one visitor, or one script, from flooding it.

- **What it counts:** grants and spends only, per visitor's address, 30 in any minute. Reading a page is never limited. A request over the limit is turned away before anything is read or written: status 429, a `Retry-After` header with the seconds to wait, and on the page "Too many requests from this address. Nothing was written. Try again in a minute."
- **Any minute, not clock minutes.** It remembers when each counted request came and forgets it a minute later. Counting per clock minute is simpler, but lets 60 through in two seconds around the turn of the minute.
- **Written by hand**, about thirty lines with tests, in `app/server/rate-limit.server.ts`. The known libraries for it are middleware for a server this app does not have; the framework's own server is used as it comes.
- **The counts live in the server's memory.** Enough for one copy of the server. Two copies would each count on their own, and a restart forgets the counts; with more copies the counts belong in a shared store.
- **Switched on by a setting** (`RATE_LIMIT_PER_MINUTE`, given in `fly.toml`). Without it there is no limit, so on your own machine a script can send a hundred spends at once to watch rule one hold. A setting that is not a whole number above zero stops the server at the start: a limit that silently is not there would be worse.
- **Its weak points.** The address comes from a header the host's proxy sets (`Fly-Client-IP`). Fly.io's pages do not say whether a visitor can set that header themselves, so it was tried on the demo: once over the limit, five more requests, each with a forged address in that header, were all refused. Visitors behind one office address share one count. And the limit slows a flood down; it does not stop someone patient.

### The hosted demo: Fly.io, one machine, one disk

- **Why Fly.io.** The data is one SQLite file, so the host must give the server a disk that survives a restart and a new deploy. Fly.io has one (a volume) and deploys a Docker image straight from the folder. The `Dockerfile` has the shape of the framework's own Docker template, with pnpm.
- **One machine, on purpose.** A volume belongs to one machine, and the token rules rest on one writer to one file. `fly deploy --ha=false` keeps the host from adding a second machine.
- **It sleeps when nobody visits.** The setting asks for the machine to be frozen, not shut down: measured on the demo, the first visit after a freeze took 0.8 seconds, after a full stop 5 seconds. On the host's trial plan, which the demo runs on, the host also shuts every machine down five minutes after it started, whoever is visiting. The next request starts it again, the data is on the disk, and an open page finds the new server by itself; that request takes the 5 seconds.
- **Anyone can write.** The task leaves login out, and a reviewer must be able to try a grant, a spend, a hold and the confirmation. The rate limiter bounds the damage, and the data is reset by hand (the command is in the README).
- **What only the live demo showed.** Sent from a browser, every grant and spend was refused with status 400, while the same request from the command line went through. The framework compares the page's address with the address the server sees; the host's proxy ends the https connection, so the server sees http, and the two differ. The framework's setting for this, `allowedActionOrigins`, now lists the demo's host. A request carrying a stranger's origin is still refused. The local Docker run could not show it: no proxy, no https.
- **Checked on the demo:** every page; the limit (30 pass, the 31st gets 429 with the seconds to wait); the data after a restart and after a new deploy; the reset by hand; a spend, a refusal and the check from a real browser; live updates between two separate browsers, and under one of the host's five-minute stops: the machine was down half a second after the signal, the open page's own line started it again three seconds later, and the page showed a grant made after that, with no reload and no error page. Holds, after their deploy onto the existing database file (no migration, the table was made when the file was opened): a hold, a settle for less than the hold and a release, each followed by a second separate browser with no reload; a spend larger than the free tokens was refused (409) while the balance alone would have covered it; and the check still said Match.

### The look: Tailwind v4, with the design's values as names

Tailwind is what the framework's own starter and templates ship, so the set-up is the one a React Router developer expects. The design's colours, typefaces and sizes are named once in `@theme` in `app/app.css`, and Tailwind's own palette is switched off, so a class can only use a colour the design has. Long lists of classes live in small components (`app/components/`), not in the screens.

Holds came after the design pages and have none: the line under the balance, the "Hold tokens" form, the "Open holds" list and its two confirmations are built from the parts the other screens already use.

Three more things differ from the design pages. A history line shows the date with the time ("28 Dec, 10:15", in the browser's time zone), because a history runs over more than one day; to give that room, the history column on a user's page is the wider of the two. The design's state "while the request is on its way: both buttons wait" is gone: the confirmation no longer stays open while waiting, the grey balance took its place. And the balance box has 24px of room above and below instead of 20, for the word under the number.

## The tests

The tests cover the token rules, holds among them, the check, the database's own rules, the rate limiter, both halves of the live line (the server's, and the page's with a stand-in for the browser) and the small helpers behind the page (how a number is written, what the page does with an answer, the balance it expects while waiting, and the words of the check's result). The screens themselves were checked in a real browser, driven by a script: every message, the lost answer, two tabs, two separate browsers, a server restarted under an open page, a busy database, a hold from placing to settling and releasing. Those runs are not kept as tests. The app has no buttons that play the awkward cases (send it twice, lose the answer, two spends at once), because a real credits system has none; the tests are where those cases can be seen.

One test uses two connections to the same database file. It shows the mechanism rule one rests on: while one write is open, the other waits its limit and writes nothing; once they take turns, the second reads the balance the first one left and is refused. What one thread cannot show is two spends at the very same instant; that part is SQLite's own guarantee of a single writer.

## Under heavier use

The limits are described; no figure is given, because nothing was measured.

- **One write at a time, for all users.** A grant for one user waits for a spend of another. A write waits at most 5 seconds for its turn, then the server answers "busy" and nothing was written; the key makes trying again safe.
- **While a write waits, the whole server waits.** The database driver is synchronous: it does one thing at a time and holds the server's one thread while it does. That is fine while this server is the only writer, because then no write ever waits. With a second writer on the same file it shows: tried with the write lock held by another process, a spend answered "busy" after 5 seconds, and page reads sent in the same moment took as long.
- **One machine.** The data is one file on one disk, and the app is one copy of the server. The rate limiter's counts and the list of live lines are in that copy's memory for the same reason.
- **Reads stay cheap.** The tables are shown in pages of 10, cut by the database, so a page reads a fixed number of rows however long the history grows. Write-ahead logging lets another connection read while a write is open; inside this one server process it changes nothing, for the reason above.
- **The next step** is PostgreSQL with a lock on one user's row, so that two users never wait for each other and the server can run as several copies. The token rules would keep their shape: the same four steps inside one transaction.

## With more time

- **Keep the refusals too**, in a second table, so that a key always gets the same answer, a refusal included.
- **A hold that expires.** An end date on the hold; a hold past it no longer counts as held and can no longer be settled. The age can be checked when the hold is read, so no background job is needed.
- **Holds in the check, and in the grey guess.** The check could also report a settled hold without its spend line. The balance box could show the held and free numbers it expects while a hold is on its way.
- **The check on a timer**, with an alert, instead of a button somebody must remember to press. And its wider meanings: comparing with a second system's records, and double entry, where tokens move between accounts and every movement adds up to zero.
- **Live updates for several copies of the server, and for many pages.** A shared channel that every copy listens to (PostgreSQL has one built in), and a line that says which user changed, so a page reads only when its own data did.
- **The screens under test.** The browser runs described above, kept as automated tests.
- **Telling "the server refused the request outright" from "no answer".** Today a request the framework itself rejects reaches the page as "No answer", which invites a retry that cannot work. That is how the refused origin first showed on the demo.
- **The key surviving a reload**, kept in the browser's session storage until its request has an answer.
- **A page of its own for a missing user**, and the small accessibility gaps a review listed: the focus after a bad amount and after choosing a user in the filter, a title per screen.
- **PostgreSQL**, as described under heavier use.
- **A login.** The app is an admin console with no sign-in, as the task allows; anything real needs one, and a record of who granted what.
