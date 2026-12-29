# Checked by hand

The automated tests sit beside the files they test, and `pnpm verify` runs them. This page lists what was checked outside them: in a real browser driven by a script, on the hosted demo, and by breaking things on purpose. None of these runs is kept as a test. What each one covered, and what it found, is written here so it is not lost. The decisions themselves are in [`NOTES.md`](../NOTES.md).

## The page: confirmation, key and "no answer"

- **A lost answer.** A spend was let through to the server and then every request was made to fail. The page said "No answer", "Try again" said "Done", and the history had one line.
- **A double charge, found by a review and closed.** After "No answer" the admin could press "Spend" again for the same thing, get a second key, and be charged twice if the first request had gone through. Since then the forms wait until "Try again" has an answer.
- **"Confirm" is off when there are too few tokens.** With a balance of 70 a spend of 71 could not be confirmed, and a forced click sent nothing. A spend of exactly the free tokens could. With the confirmation open, a grant made elsewhere turned "Confirm" on, and a spend made elsewhere turned it off. The same held for a hold, also with tokens already held. The keyboard starts on "Cancel", cannot reach the greyed button, and Enter sends nothing.
- **Every message** the page can show was seen once: done, refused, not valid, busy, too many, no answer.

## Optimistic UI

- **The rollback on a refusal.** The page's request was held back while a second spend went first. The balance showed 20, then a grey 0 with "Sending…", then "Refused" and 15. By hand this is hard to do: "Confirm" is off as soon as the page can see too few tokens.
- **"Try again" counted twice, found and changed.** A run showed 70, then 65, then a grey 60: the spend had gone through, the page had learnt of it, and "Try again" took it off the balance on the screen a second time. The grey number is counted from the balance at "Confirm" since then.
- **With the network off** the page says "No answer" and keeps the balance. The request fails so fast that the grey number cannot be seen.

## Holds

- **Two browsers.** One released a hold while the other had its settle confirmation open. The second got "This hold was already released. Nothing was done."
- **A lost settle.** The page said "No answer", "Try again" said "Done", and the history had one line.
- **A hold from placing to settling and releasing**, each step followed in a second browser.

## Live updates

- **Two tabs, and two separate browsers.** A grant or a spend made in one showed in the other with no reload: the balance, the history, the users list and the transactions table.
- **Stopping the server took three rounds.** With one page open the server did not stop at all, because a line never ends by itself. After the first fix the page came straight back to the dying server, read its data, and landed on the error page. After the second the browser kept talking to the old server on a connection it had kept open. In the end, with a page open, the server is gone 3 seconds after the signal, and the page shows a change made on the next server, with no reload and no error page.
- **A busy database.** With the write lock held by another process, a spend answered "busy" after 5 seconds and nothing was written.

## The rate limiter

- **The limit.** 30 requests passed; the 31st got status 429 with the seconds to wait.
- **A forged address.** The address comes from a header the host's proxy sets (`Fly-Client-IP`). The host's pages do not say whether a visitor can set that header themselves, so it was tried on the demo: once over the limit, five more requests, each with a forged address in that header, were all refused.

## The move to four layers

- **The same answers before and after.** A fixed list of 38 requests, covering every answer the app gives, was sent to the built app before the move, after each of its steps and from a fresh clone. The answers were identical each time. The steps that carry the two rules were moved word for word.
- **The linter's rules, broken on purpose.** An import pointing up, SQL outside `app/database/`, and a call of the write steps from a route were each written once. The linter refused every one.

## On the hosted demo

- **Every page**, the reset by hand, and the data after a restart and after a new deploy.
- **A spend, a refusal and the check** from a real browser.
- **Live updates between two separate browsers**, and under one of the host's five-minute stops: the machine was down half a second after the signal, the open page's own line started it again three seconds later, and the page showed a grant made after that, with no reload and no error page.
- **Holds, after their deploy onto the existing database file.** No migration was needed: the table was made when the file was opened. A hold, a settle for less than the hold and a release were each followed in a second browser. A spend larger than the free tokens was refused (409) while the balance alone would have covered it, and the check still said Match.
- **The refused origin.** Sent from a browser, every grant and spend was refused with status 400, while the same request from the command line went through. The local Docker run could not show it: it has no proxy and no https. The cause and the setting that answers it are in the notes.
- **After each later deploy:** the data read before and after was identical, the pages answered, and the live line said "connected".
