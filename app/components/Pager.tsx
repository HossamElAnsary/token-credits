import { Link, useSearchParams } from "react-router";

import { tokens } from "~/ui/format";
import type { Page } from "~/database/types";

import { Arrow } from "./Arrow";
import { NUMBER } from "./Table";

const STEP =
  "border-line bg-surface text-ink inline-flex h-10 items-center gap-1.5 rounded-full border text-sm font-medium no-underline";

type Props = {
  page: Page<unknown>;
  /** What is counted: "Lines 1–7 of 7" or "Users 1–5 of 5". */
  noun: "Lines" | "Users" | "Holds";
  /** What a screen reader calls this navigation: "Pages of transactions". */
  label: string;
  /** The name of this table's page in the address. A screen with two tables gives the second its own. */
  param?: string;
};

/**
 * "Lines 11–20 of 25 · Previous · Page 2 of 3 · Next". Previous and Next are
 * plain links that change only this table's page in the address and keep everything else
 * in it, such as the chosen user. At the first and last page they are dimmed
 * and are not links.
 */
export function Pager({ page, noun, label, param = "page" }: Props) {
  const [search] = useSearchParams();

  // An empty table says so itself; there is nothing to count or to page.
  if (page.total === 0) return null;

  function addressOf(number: number): string {
    const next = new URLSearchParams(search);
    next.set(param, String(number));
    return `?${next}`;
  }

  const previous = (
    <>
      <Arrow to="left" />
      Previous
    </>
  );
  const next = (
    <>
      Next
      <Arrow to="right" />
    </>
  );

  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3"
    >
      <span className="text-hint text-stone">
        {noun}{" "}
        <span className={NUMBER}>
          {tokens(page.from)}–{tokens(page.to)}
        </span>{" "}
        of <span className={NUMBER}>{tokens(page.total)}</span>
      </span>
      <div className="flex items-center gap-3">
        {page.page > 1 ? (
          <Link to={addressOf(page.page - 1)} className={`${STEP} pr-4 pl-3`}>
            {previous}
          </Link>
        ) : (
          <span aria-disabled="true" className={`${STEP} pr-4 pl-3 opacity-40`}>
            {previous}
          </span>
        )}
        <span className="text-hint whitespace-nowrap text-stone">
          Page <span className={NUMBER}>{tokens(page.page)}</span> of{" "}
          <span className={NUMBER}>{tokens(page.pageCount)}</span>
        </span>
        {page.page < page.pageCount ? (
          <Link to={addressOf(page.page + 1)} className={`${STEP} pr-3 pl-4`}>
            {next}
          </Link>
        ) : (
          <span aria-disabled="true" className={`${STEP} pr-3 pl-4 opacity-40`}>
            {next}
          </span>
        )}
      </div>
    </nav>
  );
}
