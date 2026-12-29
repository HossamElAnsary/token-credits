import { type Ref, useState } from "react";

import { tokens } from "~/ui/format";
import { parseAmount } from "~/tokens/checks";
import type { OpenHold } from "~/database/reads";

import { MainButton, QuietButton } from "./Button";
import { DIALOG, DIALOG_TITLE, Row } from "./ConfirmDialog";

/** What the admin asked to do with one open hold. */
export type CloseAsk =
  { kind: "settle"; hold: OpenHold } | { kind: "release"; hold: OpenHold };

type Props = {
  /** The page opens and closes the dialog through this. */
  ref: Ref<HTMLDialogElement>;
  /** Null before anything was asked. */
  ask: CloseAsk | null;
  userName: string;
  /** The page closes the dialog and sends the request; `charge` only for a settle. */
  onConfirm: (charge?: number) => void;
};

/**
 * The confirmation for an open hold. A settle asks how much to charge, from 1
 * up to the amount held; the rest goes back. A release charges nothing.
 * Nothing is sent until Confirm.
 */
export function CloseHoldDialog({ ref, ask, userName, onConfirm }: Props) {
  const [badCharge, setBadCharge] = useState(false);
  const held = ask?.hold.amount ?? 0;

  function confirm(form: HTMLFormElement | null) {
    if (ask?.kind !== "settle") return onConfirm();
    // The same check the server runs: a whole number, at most the hold.
    const charge = parseAmount(
      String(new FormData(form ?? undefined).get("charge")),
    );
    const bad = charge === null || charge > held;
    setBadCharge(bad);
    if (!bad) onConfirm(charge);
  }

  return (
    <dialog
      ref={ref}
      aria-label={
        ask?.kind === "release" ? "Confirm the release" : "Confirm the settle"
      }
      className={DIALOG}
    >
      {ask && (
        // method="dialog": the Cancel button closes the dialog by itself.
        <form method="dialog" className="flex flex-col gap-5">
          <h2 className={DIALOG_TITLE}>
            {ask.kind === "settle" ? "Settle" : "Release"} the hold of{" "}
            {tokens(held)} for {userName}?
          </h2>
          {ask.kind === "settle" ? (
            <div className="flex flex-col gap-2">
              <label htmlFor="settle-charge" className="text-hint text-stone">
                Charge
              </label>
              <input
                id="settle-charge"
                name="charge"
                defaultValue={held}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={badCharge}
                aria-describedby="settle-charge-hint"
                // Enter in a field presses the form's first button, which is
                // Cancel: the dialog would close and nothing would be sent,
                // looking just like a settle that went out. Enter confirms.
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  confirm(event.currentTarget.form);
                }}
                className={`h-12 w-full rounded-full border bg-paper px-4.5 font-mono text-control text-ink tabular-nums ${badCharge ? "border-refused" : "border-line"}`}
              />
              <span
                id="settle-charge-hint"
                className={`text-hint ${badCharge ? "text-refused" : "text-stone"}`}
              >
                {badCharge
                  ? `Enter a whole number from 1 to ${tokens(held)}.`
                  : `Charge 1 to ${tokens(held)}. The rest goes back to ${userName}.`}
              </span>
            </div>
          ) : (
            <p className="text-sm text-stone">
              All {tokens(held)} tokens are free again. Nothing is charged.
            </p>
          )}
          {ask.hold.note && (
            <div className="text-sm">
              <Row name="What for">
                <span className="text-right">{ask.hold.note}</span>
              </Row>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <QuietButton type="submit">Cancel</QuietButton>
            <MainButton
              type="button"
              onClick={(event) => confirm(event.currentTarget.form)}
            >
              Confirm {ask.kind}
            </MainButton>
          </div>
        </form>
      )}
    </dialog>
  );
}
