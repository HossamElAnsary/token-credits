import { type FormEvent, type Ref, useState } from "react";

import { AMOUNT_HINT } from "~/ui/answer";
import { MAX_NOTE, cleanNote, parseAmount } from "~/tokens/checks";
import type { Kind } from "~/database/types";

import { MainButton, QuietButton } from "./Button";
import { Panel } from "./Panel";

/** What the admin asked for, read from the form and already checked. */
export type Ask = {
  kind: Kind | "hold";
  amount: number;
  note: string | null;
};

const FIELD =
  "h-12 w-full rounded-full border bg-paper px-4.5 text-control text-ink";

// The words of each form, from the design.
const WORDS = {
  spend: { title: "Spend tokens", note: "What for", button: "Spend" },
  grant: { title: "Grant tokens", note: "Reason", button: "Grant" },
  hold: { title: "Hold tokens", note: "What for", button: "Hold" },
};

type Props = {
  kind: Ask["kind"];
  /** An example of a note, shown while the field is empty. */
  example?: string;
  /** Called with a valid request. Nothing has been sent yet: the confirmation comes next. */
  onAsk: (ask: Ask) => void;
  /** True while an earlier request is on its way or has no answer yet: nothing new can be asked. */
  waiting: boolean;
  /** The page empties the form through this once the server has done the work. */
  ref: Ref<HTMLFormElement>;
};

/** The Amount and note fields with their button, for a spend, a grant or a hold. */
export function TokenForm({ kind, example, onAsk, waiting, ref }: Props) {
  const [badAmount, setBadAmount] = useState(false);
  const words = WORDS[kind];
  const Button = kind === "spend" ? MainButton : QuietButton;

  function ask(event: FormEvent<HTMLFormElement>) {
    // The form itself sends nothing: it only opens the confirmation.
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // The same check the server runs, so a typing mistake is caught at once.
    // The server still checks: it does not trust the browser.
    const amount = parseAmount(String(form.get("amount")));
    setBadAmount(amount === null);
    if (amount !== null) {
      onAsk({ kind, amount, note: cleanNote(form.get("note")) });
    }
  }

  return (
    <Panel>
      <h2 className="text-xl font-medium tracking-[-0.4px]">{words.title}</h2>
      <form
        ref={ref}
        onSubmit={ask}
        onReset={() => setBadAmount(false)}
        noValidate
        className="flex flex-col gap-5"
      >
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor={`${kind}-amount`} className="text-hint text-stone">
              Amount
            </label>
            <input
              id={`${kind}-amount`}
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={badAmount}
              aria-describedby={badAmount ? `${kind}-amount-hint` : undefined}
              className={`${FIELD} font-mono tabular-nums ${badAmount ? "border-refused" : "border-line"}`}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${kind}-note`} className="text-hint text-stone">
              {words.note}
            </label>
            <input
              id={`${kind}-note`}
              name="note"
              maxLength={MAX_NOTE}
              placeholder={example}
              autoComplete="off"
              className={`${FIELD} border-line`}
            />
          </div>
        </div>
        {badAmount && (
          <span id={`${kind}-amount-hint`} className="text-hint text-refused">
            {AMOUNT_HINT}
          </span>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={waiting}>
            {words.button}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
