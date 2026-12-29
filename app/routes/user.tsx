import { useEffect, useRef, useState } from "react";
import {
  data,
  Link,
  type ShouldRevalidateFunctionArgs,
  useFetcher,
} from "react-router";

import { Arrow } from "~/components/Arrow";
import { BalanceBox } from "~/components/BalanceBox";
import { ConfirmDialog } from "~/components/ConfirmDialog";
import { HistoryTable } from "~/components/HistoryTable";
import { Message } from "~/components/Message";
import { Pager } from "~/components/Pager";
import { Panel } from "~/components/Panel";
import { type Ask, TokenForm } from "~/components/TokenForm";
import { announce } from "~/changes.server";
import { db } from "~/db.server";
import {
  ANSWER_WAIT_MS,
  type Limited,
  isNoAnswer,
  messageFor,
  orNoAnswer,
  statusOf,
} from "~/lib/answer";
import { tokens } from "~/lib/format";
import { expectedBalance } from "~/lib/optimistic";
import { secondsToWait } from "~/rate-limit.server";
import { cleanNote, parseAmount } from "~/tokens/checks";
import { getUser, listTransactions, parseId, parsePage } from "~/tokens/read";
import { type Outcome, grant, spend } from "~/tokens/rules";

import type { Route } from "./+types/user";

export function loader({ params, url }: Route.LoaderArgs) {
  const id = parseId(params.userId);
  const user = id === null ? null : getUser(db, id);
  if (!user) throw data("No such user", { status: 404 });

  return {
    user,
    history: listTransactions(db, {
      userId: user.id,
      page: parsePage(url.searchParams.get("page")),
    }),
  };
}

// The server's side of a grant or a spend. It reads the form, hands it to the
// token rules and reports what they decided. It decides nothing itself.
export async function action({ params, request }: Route.ActionArgs) {
  // On the hosted demo: too many grants and spends from one address are
  // turned away here, before anything is read or written.
  const wait = secondsToWait(request);
  if (wait > 0) {
    const limited: Limited = { status: "limited" };
    return data(limited, {
      status: 429,
      headers: { "Retry-After": String(wait) },
    });
  }

  const form = await request.formData();
  const kind = form.get("kind");
  if (kind !== "grant" && kind !== "spend") {
    throw data("A request is a grant or a spend", { status: 400 });
  }

  const userId = parseId(params.userId);
  const key = form.get("key");
  const outcome: Outcome =
    userId === null
      ? { status: "invalid", reason: "user" }
      : (kind === "grant" ? grant : spend)(db, {
          userId,
          // Not a whole number: NaN, which the rules refuse as a bad amount.
          amount: parseAmount(String(form.get("amount"))) ?? NaN,
          key: typeof key === "string" ? key : null,
          note: cleanNote(form.get("note")),
        });

  // Something was written: every open page, in any browser, is told to read
  // again. A second attempt with the same key wrote nothing new.
  if (outcome.status === "done" && !outcome.replayed) announce();

  // Returned, not thrown: a refusal is an answer the page shows, not an error.
  return data(outcome, { status: statusOf(outcome) });
}

// A header the action sets (the rate limiter's "Retry-After") is sent only if
// the route passes it on.
export function headers({ actionHeaders }: Route.HeadersArgs) {
  return actionHeaders;
}

// The browser's side: it passes the request on to the action above and waits
// for the answer, but only so long.
export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return orNoAnswer(serverAction(), ANSWER_WAIT_MS);
}

// When to read this page's data again after a grant or a spend.
//
// After any answer from the server: yes, a refusal included. The framework
// skips that after a 4xx answer, but a refusal is exactly when the page is out
// of date: someone else spent first, and the balance on the screen must
// become the true one.
//
// After "no answer": no. The network may be down, and a read that fails would
// replace the page, and the key it holds, with the error page.
export function shouldRevalidate({
  formMethod,
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod !== "POST") return defaultShouldRevalidate;
  return !isNoAnswer(actionResult);
}

/** One thing the admin decided to do. The key names it, however often it is sent. */
type Intent = Ask & { key: string };

export default function UserRoute({ loaderData }: Route.ComponentProps) {
  // The key ties everything the page remembers (the last answer, the request
  // waiting for one) to this user: opening another user starts empty.
  return <UserPage key={loaderData.user.id} {...loaderData} />;
}

function UserPage({ user, history }: Route.ComponentProps["loaderData"]) {
  const fetcher = useFetcher<typeof clientAction>();
  // What the admin last asked for, with its key. The confirmation shows it,
  // Confirm sends it, and "Try again" sends it again, unchanged.
  const [intent, setIntent] = useState<Intent | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const spendForm = useRef<HTMLFormElement>(null);
  const grantForm = useRef<HTMLFormElement>(null);

  const messageBox = useRef<HTMLDivElement>(null);

  const sending = fetcher.state !== "idle";
  const answer = fetcher.data;
  const message = answer ? messageFor(answer, user.name) : null;
  // One request at a time. While one is on its way, or ended in "no answer",
  // nothing new can be asked: the only way on is "Try again", which sends the
  // same key. Otherwise the admin could ask for the same spend a second time,
  // get a second key, and be charged twice if the first one had gone through.
  const waiting = sending || isNoAnswer(answer);
  // Optimistic UI: while the request is on its way the page already shows the
  // balance it expects, in grey. The server's answer replaces it: its own
  // number after "done", the old number after anything else.
  //
  // The guess starts from the balance at Confirm, not from the one on the page
  // now: after a lost answer the page may have read again (live updates) and
  // already hold this spend, and "Try again" must not take it off twice.
  const [sentFrom, setSentFrom] = useState(user.balance);
  const expected = expectedBalance(sentFrom, {
    state: fetcher.state,
    sent: fetcher.formData,
    answer,
  });

  function ask(next: Ask) {
    if (waiting) return;
    // The key is made here, once, when the admin decides. A double click, a
    // lost answer and "Try again" all send this same key, and the server
    // charges a key once.
    setIntent({ ...next, key: crypto.randomUUID() });
  }

  function send(intent: Intent) {
    void fetcher.submit(
      {
        kind: intent.kind,
        amount: String(intent.amount),
        note: intent.note ?? "",
        key: intent.key,
      },
      { method: "post" },
    );
  }

  // Open the confirmation once its words are on the page, so the browser
  // finds the Cancel button to put the focus on.
  useEffect(() => {
    if (intent) dialog.current?.showModal();
  }, [intent]);

  // Confirm: the confirmation closes at once, so the balance behind it can be
  // seen changing, and the request goes out. Once: a second click finds the
  // request already on its way.
  function confirm() {
    if (!intent || sending) return;
    dialog.current?.close();
    setSentFrom(user.balance);
    send(intent);
  }

  // An answer came (or the wait ended): empty the form whose work is done.
  // After a refusal the fields stay, to be corrected.
  useEffect(() => {
    if (!answer) return;
    if (answer.status === "done") {
      (answer.kind === "spend" ? spendForm : grantForm).current?.reset();
    }
    // The message is at the top of the page and the forms are further down:
    // bring it into view, or the answer is given where nobody is looking.
    messageBox.current?.scrollIntoView({ block: "nearest" });
  }, [answer]);

  return (
    <>
      {message && (
        <Message
          ref={messageBox}
          tone={message.tone}
          tag={message.tag}
          action={
            isNoAnswer(answer) &&
            intent && (
              <button
                type="button"
                disabled={sending}
                onClick={() => send(intent)}
                className="h-11 cursor-pointer rounded-full bg-amber px-4.5 text-sm font-semibold text-ink disabled:cursor-default disabled:opacity-55"
              >
                {sending ? "Sending…" : "Try again"}
              </button>
            )
          }
        >
          {message.text}
        </Message>
      )}

      <Link
        to="/users"
        className="inline-flex h-11 items-center gap-1.5 self-start text-sm font-medium"
      >
        <Arrow to="left" />
        All users
      </Link>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-title">{user.name}</h1>
        <span className="text-hint text-stone">
          User {tokens(user.position)} of {tokens(user.count)}
        </span>
      </div>

      {/* Two columns, the history the wider one so a line's date, numbers and
          note fit without scrolling; one under the other in a narrow window. */}
      <div className="grid items-start gap-6 min-[860px]:grid-cols-[2fr_3fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <BalanceBox balance={user.balance} expected={expected} />
          <TokenForm
            kind="spend"
            onAsk={ask}
            waiting={waiting}
            ref={spendForm}
          />
          <TokenForm
            kind="grant"
            example="Welcome bonus"
            onAsk={ask}
            waiting={waiting}
            ref={grantForm}
          />
        </div>
        <div className="min-w-0">
          <Panel>
            <h2 className="text-xl font-medium tracking-[-0.4px]">History</h2>
            <p className="text-sm text-stone">
              Grants and charged spends, newest first. A refused spend leaves no
              line.
            </p>
            <HistoryTable lines={history.rows} withUser={false} />
            <Pager
              page={history}
              noun="Lines"
              label={`Pages of ${user.name}'s history`}
            />
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        ref={dialog}
        ask={intent}
        user={user}
        onConfirm={confirm}
      />
    </>
  );
}
