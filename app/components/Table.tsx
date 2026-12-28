// The parts of a table, so the Users table and the history table look the same.

import type { ReactNode } from "react";

// A number in a table: the mono typeface with digits of equal width, so
// amounts line up under each other.
export const NUMBER = "font-mono tabular-nums";

const CELL = "border-line border-b px-4 py-3.5";

type CellProps = { className?: string; children?: ReactNode };

/**
 * The rounded frame and the table inside it. A narrow window scrolls the table
 * sideways inside the frame instead of squeezing the columns; `className`
 * carries the width below which that starts.
 */
export function Table({ className = "", children }: CellProps) {
  return (
    <div className="overflow-x-auto rounded-box border border-line">
      <table
        className={`w-full border-separate border-spacing-0 text-sm ${className}`}
      >
        {children}
      </table>
    </div>
  );
}

/** A column's heading. */
export function Th({ className = "", children }: CellProps) {
  return (
    <th
      scope="col"
      className={`border-b border-line px-4 py-3 text-left text-xs font-semibold tracking-[0.8px] whitespace-nowrap text-stone uppercase ${className}`}
    >
      {children}
    </th>
  );
}

/** The rows. The last one has no line under it: the frame is already there. */
export function Rows({ children }: { children: ReactNode }) {
  return <tbody className="[&>tr:last-child>*]:border-b-0">{children}</tbody>;
}

/** The cell that names its row, such as the user's name. */
export function RowHeader({ className = "", children }: CellProps) {
  return (
    <th scope="row" className={`${CELL} text-left font-semibold ${className}`}>
      {children}
    </th>
  );
}

export function Td({ className = "", children }: CellProps) {
  return <td className={`${CELL} ${className}`}>{children}</td>;
}
