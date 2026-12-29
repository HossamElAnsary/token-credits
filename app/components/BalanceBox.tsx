import { tokens } from "~/lib/format";

import { NUMBER } from "./Table";

type Props = {
  /** The kept balance, as the server last gave it. */
  balance: number;
  /** The tokens set aside by open holds. */
  held: number;
  /** The balance the page expects while a request is on its way; null when nothing is. */
  expected: number | null;
};

/**
 * The large balance on a user's page. An expected balance is shown in grey
 * with "Sending…" under it: the page never shows as certain a number the
 * server has not confirmed. When tokens are held, a line under the number says
 * how many, and how many are free.
 */
export function BalanceBox({ balance, held, expected }: Props) {
  const shown = expected ?? balance;
  return (
    <div className="flex items-center justify-between gap-4 rounded-[24px] border border-line bg-paper px-6 py-6">
      <div className="relative flex flex-col gap-1">
        <span className="text-xs font-semibold tracking-[0.8px] text-stone uppercase">
          Balance
        </span>
        <span
          className={`${NUMBER} text-[52px] leading-[1.1] ${expected === null ? "" : "text-stone"}`}
        >
          {tokens(shown)}
        </span>
        {held > 0 && (
          <span className="text-hint text-stone">
            <span className={NUMBER}>{tokens(held)}</span> held ·{" "}
            <span className={NUMBER}>{tokens(Math.max(0, shown - held))}</span>{" "}
            free
          </span>
        )}
        {/* Placed in the box's own bottom space, so nothing below moves when
            it comes and goes. The box is 4px roomier than in the design to
            give it that space. */}
        {expected !== null && (
          <span className="absolute top-full left-0 text-hint leading-none text-stone">
            Sending…
          </span>
        )}
      </div>
      <span className="rounded-full bg-amber px-3.5 py-1.5 text-hint font-semibold text-ink">
        tokens
      </span>
    </div>
  );
}
