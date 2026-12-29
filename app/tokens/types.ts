// What the rules are asked and what they answer. Types only: the browser's
// code may import them.

import type { Busy, Kind } from "~/database/types";

/** One intent to grant or to spend, as the caller sends it. */
export type TokenRequest = {
  userId: number;
  amount: number;
  /** The idempotency key the caller made for this intent; every attempt carries the same one. */
  key: string | null;
  note: string | null;
};

export type Outcome =
  /** Written, or written by an earlier attempt with the same key (`replayed`). */
  | {
      status: "done";
      kind: Kind;
      amount: number;
      balanceAfter: number;
      replayed: boolean;
    }
  /** A spend larger than the free tokens: the balance minus what is held. Nothing was written and nothing is kept. */
  | { status: "refused"; balance: number; held: number; amount: number }
  /** The request itself is not well made. Nothing was written. */
  | {
      status: "invalid";
      reason: "amount" | "key" | "key_reused" | "note" | "user";
    }
  /** Another write held the database for longer than this one may wait. Nothing was written. */
  | Busy;

export type HoldOutcome =
  /** Done, or done by an earlier attempt with the same key (`replayed`). */
  | {
      status: "done";
      kind: "hold";
      holdId: number;
      amount: number;
      replayed: boolean;
    }
  | {
      status: "done";
      kind: "settle";
      holdId: number;
      /** What was charged. */
      amount: number;
      /** The rest of the hold, free again. */
      givenBack: number;
      balanceAfter: number;
      replayed: boolean;
    }
  | {
      status: "done";
      kind: "release";
      holdId: number;
      amount: number;
      replayed: boolean;
    }
  /** A hold larger than the free tokens. Nothing was written and nothing is kept. */
  | {
      status: "refused";
      kind: "hold";
      balance: number;
      held: number;
      amount: number;
    }
  /** The hold was settled or released before, by another request. Nothing was written. */
  | { status: "closed"; state: "settled" | "released" }
  /** The request itself is not well made. Nothing was written. */
  | {
      status: "invalid";
      reason:
        | "amount"
        | "key"
        | "key_reused"
        | "note"
        | "user"
        /** No such hold for this user. */
        | "hold"
        /** A settle for more than the hold. */
        | "over";
    }
  | Busy;

export type Mismatch = {
  userId: number;
  userName: string;
  /** The number in the users table. */
  kept: number;
  /** The user's grants minus the user's spends. */
  fromHistory: number;
  /**
   * The first line whose "balance after" does not follow from the line before
   * it. `position` counts the user's lines from the oldest, starting at 1.
   * Null when every line follows and only the kept balance is off.
   */
  firstBadLine: { position: number; found: number; expected: number } | null;
};

export type Check = {
  /** How many users were checked: all of them. */
  users: number;
  /** How many lines were read: all of them, never one page. */
  lines: number;
  mismatches: Mismatch[];
};
