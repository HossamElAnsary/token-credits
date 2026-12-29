import type { ReactNode, Ref } from "react";

import { signed, tokens } from "~/lib/format";
import { balanceAfter } from "~/lib/optimistic";

import { MainButton, QuietButton } from "./Button";
import { NUMBER } from "./Table";
import type { Ask } from "./TokenForm";

// The words of each confirmation, from the design.
const WORDS = {
  spend: { label: "Confirm the spend", row: "This spend", note: "What for" },
  grant: { label: "Confirm the grant", row: "This grant", note: "Reason" },
};

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-stone">{name}</span>
      {children}
    </div>
  );
}

type Props = {
  /** The page opens and closes the dialog through this. */
  ref: Ref<HTMLDialogElement>;
  /** What is about to be sent; null before anything was asked. */
  ask: Ask | null;
  user: { name: string; balance: number };
  /** The page closes the dialog and sends the request. */
  onConfirm: () => void;
};

/**
 * "Spend 30 tokens from Sara?" with the balance before and after. Nothing is
 * sent until Confirm. It is the browser's own <dialog>, opened with
 * showModal(): the browser keeps the keyboard inside it, closes it on Esc,
 * and puts the focus on its first button, which is Cancel.
 */
export function ConfirmDialog({ ref, ask, user, onConfirm }: Props) {
  const words = ask ? WORDS[ask.kind] : WORDS.spend;
  // The server decides, with the balance it reads at that moment. This is
  // only what the page can already see.
  const after = ask ? balanceAfter(user.balance, ask.kind, ask.amount) : null;
  const notEnough = ask !== null && after === null;

  return (
    <dialog
      ref={ref}
      aria-label={words.label}
      className="mx-auto mt-[180px] w-[calc(100%-48px)] max-w-[440px] rounded-dialog border border-line bg-surface p-7 text-ink backdrop:bg-ink/45"
    >
      {ask && (
        // method="dialog": the Cancel button closes the dialog by itself.
        <form method="dialog" className="flex flex-col gap-5">
          <h2 className="text-2xl leading-[1.2] font-medium tracking-[-0.6px]">
            {ask.kind === "spend"
              ? `Spend ${tokens(ask.amount)} tokens from ${user.name}?`
              : `Grant ${tokens(ask.amount)} tokens to ${user.name}?`}
          </h2>
          <div className="flex flex-col gap-2.5 text-sm">
            <Row name="Balance now">
              <span className={NUMBER}>{tokens(user.balance)}</span>
            </Row>
            <Row name={words.row}>
              <span className={NUMBER}>{signed(ask.kind, ask.amount)}</span>
            </Row>
            <div className="flex items-baseline justify-between gap-4 border-t border-line pt-2.5">
              <span className="font-semibold">Balance after</span>
              {after === null ? (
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
              {user.name} has {tokens(user.balance)}. The server will refuse
              this spend.
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <QuietButton type="submit">Cancel</QuietButton>
            <MainButton type="button" onClick={onConfirm}>
              {ask.kind === "spend" ? "Confirm spend" : "Confirm grant"}
            </MainButton>
          </div>
        </form>
      )}
    </dialog>
  );
}
