import type { ReactNode, Ref } from "react";

import { signed, tokens } from "~/ui/format";

import { MainButton, QuietButton } from "./Button";
import { NUMBER } from "./Table";
import type { Ask } from "./TokenForm";

// The words of each confirmation, from the design; the hold's follow them.
const WORDS = {
  spend: { label: "Confirm the spend", row: "This spend", note: "What for" },
  grant: { label: "Confirm the grant", row: "This grant", note: "Reason" },
  hold: { label: "Confirm the hold", row: "This hold", note: "What for" },
};

export function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-stone">{name}</span>
      {children}
    </div>
  );
}

/** The look every confirmation shares: the browser's own <dialog>, opened with showModal(). */
export const DIALOG =
  "mx-auto mt-[180px] w-[calc(100%-48px)] max-w-[440px] rounded-dialog border border-line bg-surface p-7 text-ink backdrop:bg-ink/45";
export const DIALOG_TITLE =
  "text-2xl leading-[1.2] font-medium tracking-[-0.6px]";

type Props = {
  /** The page opens and closes the dialog through this. */
  ref: Ref<HTMLDialogElement>;
  /** What is about to be sent; null before anything was asked. */
  ask: Ask | null;
  user: { name: string; balance: number; held: number };
  /** The page closes the dialog and sends the request. */
  onConfirm: () => void;
};

/**
 * "Spend 30 tokens from Sara?" with the balance before and after; for a hold,
 * the free tokens before and after. Nothing is sent until Confirm, and Confirm
 * is off while the page can see there are not enough tokens. It is the
 * browser's own <dialog>, opened with showModal(): the browser keeps the
 * keyboard inside it, closes it on Esc, and puts the focus on its first
 * button, which is Cancel.
 */
export function ConfirmDialog({ ref, ask, user, onConfirm }: Props) {
  const kind = ask?.kind ?? "spend";
  const words = WORDS[kind];
  const amount = ask?.amount ?? 0;
  const free = user.balance - user.held;
  // A hold changes the free tokens and leaves the balance; the other two
  // change the balance.
  const now = kind === "hold" ? free : user.balance;
  const after = kind === "grant" ? now + amount : now - amount;
  // A spend or a hold may use the free tokens. When the page can already see
  // there are not enough, Confirm is off and the dialog says why. The numbers
  // are the page's latest, so a grant made elsewhere turns Confirm on again.
  // This saves a request that cannot succeed; it is not the rule. The server
  // still decides, with what it reads at that moment.
  const notEnough = kind !== "grant" && amount > free;

  return (
    <dialog ref={ref} aria-label={words.label} className={DIALOG}>
      {ask && (
        // method="dialog": the Cancel button closes the dialog by itself.
        <form method="dialog" className="flex flex-col gap-5">
          <h2 className={DIALOG_TITLE}>
            {kind === "spend" && `Spend ${tokens(amount)} tokens from `}
            {kind === "grant" && `Grant ${tokens(amount)} tokens to `}
            {kind === "hold" && `Hold ${tokens(amount)} tokens for `}
            {user.name}?
          </h2>
          <div className="flex flex-col gap-2.5 text-sm">
            <Row name={kind === "hold" ? "Free now" : "Balance now"}>
              <span className={NUMBER}>{tokens(now)}</span>
            </Row>
            {kind === "spend" && user.held > 0 && (
              <Row name="Held">
                <span className={NUMBER}>{tokens(user.held)}</span>
              </Row>
            )}
            <Row name={words.row}>
              <span className={NUMBER}>
                {signed(kind === "grant" ? "grant" : "spend", amount)}
              </span>
            </Row>
            <div className="flex items-baseline justify-between gap-4 border-t border-line pt-2.5">
              <span className="font-semibold">
                {kind === "hold" ? "Free after" : "Balance after"}
              </span>
              {notEnough ? (
                <span className="text-refused">not enough tokens</span>
              ) : (
                <span className={`${NUMBER} text-xl`}>{tokens(after)}</span>
              )}
            </div>
            {ask.note && (
              <Row name={words.note}>
                <span className="text-right">{ask.note}</span>
              </Row>
            )}
          </div>
          {notEnough && (
            <p className="text-hint text-refused">
              {user.name} has{" "}
              {user.held === 0
                ? tokens(user.balance)
                : `${tokens(free)} free tokens`}
              . This {kind} cannot be confirmed.
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <QuietButton type="submit">Cancel</QuietButton>
            <MainButton type="button" disabled={notEnough} onClick={onConfirm}>
              Confirm {kind}
            </MainButton>
          </div>
        </form>
      )}
    </dialog>
  );
}
