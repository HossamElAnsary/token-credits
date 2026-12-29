// The shapes of the data: what a row, a page of rows and a key's earlier use
// look like. Types only: the browser's code may import them.

/** The two kinds of history line. */
export type Kind = "grant" | "spend";

/** Another write held the database for longer than this one may wait. Nothing was written. */
export type Busy = { status: "busy" };

/** What a key was used for before. */
export type Used =
  | { for: Kind; amount: number; balanceAfter: number }
  | { for: "hold"; holdId: number; amount: number }
  | { for: "settle"; holdId: number; amount: number; balanceAfter: number }
  | { for: "release"; holdId: number; amount: number };

/** A hold as the rules read it inside a write. */
export type HeldRow = {
  amount: number;
  state: "open" | "settled" | "released";
  note: string | null;
};

export type Page<T> = {
  rows: T[];
  /** How many rows there are on all pages together. */
  total: number;
  page: number;
  pageCount: number;
  /** The first and the last row of this page, counted from 1; both 0 when there are no rows. */
  from: number;
  to: number;
};

/** One history line as a screen shows it. The idempotency key is left out on purpose. */
export type Line = {
  id: number;
  userId: number;
  userName: string;
  kind: Kind;
  amount: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
};

export type UserRow = {
  id: number;
  name: string;
  balance: number;
  last: { kind: Kind; amount: number; createdAt: string } | null;
};

/** One open hold as a screen shows it. Its key is left out on purpose. */
export type OpenHold = {
  id: number;
  amount: number;
  note: string | null;
  createdAt: string;
};

export type UserDetails = {
  id: number;
  name: string;
  balance: number;
  /** The tokens set aside by open holds. Free to spend or hold: the balance minus this. */
  held: number;
  /** "User 4 of 5": the place among the users, and how many there are. */
  position: number;
  count: number;
};
