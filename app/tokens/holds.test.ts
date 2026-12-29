import { beforeEach, describe, expect, test } from "vitest";

import { type Db, open } from "~/database/open";
import { hold, release, settle } from "./holds";
import { getUser, listOpenHolds } from "~/database/reads";
import { checkBalances } from "./reconcile";
import { grant, spend } from "./rules";
import { seedUsers } from "~/database/seed";

const SARA = 1;
const OMAR = 2;

// One key per intent, as in the tests of grant and spend.
const K1 = "key-000000K1";
const K2 = "key-000000K2";
const K3 = "key-000000K3";
const K4 = "key-000000K4";
const K5 = "key-000000K5";

let db: Db;

// Sara starts every test with 100 tokens and one history line.
beforeEach(() => {
  db = open(":memory:");
  seedUsers(db);
  grant(db, { userId: SARA, amount: 100, key: "key-00000000", note: null });
});

/** What the database holds for one user, read directly. */
function stateOf(userId: number) {
  const { balance } = db
    .prepare("SELECT balance FROM users WHERE id = ?")
    .get(userId) as { balance: number };
  const lines = db
    .prepare(
      "SELECT kind, amount, balance_after, note FROM transactions WHERE user_id = ? ORDER BY id",
    )
    .all(userId);
  const holds = db
    .prepare(
      "SELECT amount, state, note FROM holds WHERE user_id = ? ORDER BY id",
    )
    .all(userId);
  return { balance, lines, holds };
}

const FIRST_GRANT = {
  kind: "grant",
  amount: 100,
  balance_after: 100,
  note: null,
};

/** Places a hold for Sara and returns its id. */
function placed(amount: number, key: string, note: string | null = null) {
  const answer = hold(db, { userId: SARA, amount, key, note });
  if (answer.status !== "done") throw new Error("the hold was not placed");
  return answer.holdId;
}

describe("a hold sets tokens aside", () => {
  test("the balance and the history stay as they are, and the tokens are no longer free", () => {
    const answer = hold(db, {
      userId: SARA,
      amount: 60,
      key: K1,
      note: "Image batch",
    });

    expect(answer).toEqual({
      status: "done",
      kind: "hold",
      holdId: 1,
      amount: 60,
      replayed: false,
    });
    expect(stateOf(SARA)).toEqual({
      balance: 100,
      lines: [FIRST_GRANT],
      holds: [{ amount: 60, state: "open", note: "Image batch" }],
    });
    expect(getUser(db, SARA)).toMatchObject({ balance: 100, held: 60 });
  });

  test("rule one in its new form: a spend may use only the tokens that are not held", () => {
    placed(60, K1);

    expect(
      spend(db, { userId: SARA, amount: 41, key: K2, note: null }),
    ).toEqual({ status: "refused", balance: 100, held: 60, amount: 41 });
    expect(
      spend(db, { userId: SARA, amount: 40, key: K3, note: null }),
    ).toMatchObject({ status: "done", balanceAfter: 60 });
  });

  test("a hold larger than the free tokens is refused, and nothing is written", () => {
    placed(60, K1);

    expect(hold(db, { userId: SARA, amount: 41, key: K2, note: null })).toEqual(
      {
        status: "refused",
        kind: "hold",
        balance: 100,
        held: 60,
        amount: 41,
      },
    );
    expect(stateOf(SARA).holds).toHaveLength(1);
  });

  test("the whole balance can be held, and then nothing can be spent", () => {
    placed(100, K1);

    expect(
      spend(db, { userId: SARA, amount: 1, key: K2, note: null }),
    ).toMatchObject({ status: "refused", held: 100 });
  });

  test("a refused hold is not kept: after a grant the same key places it", () => {
    const ask = { userId: SARA, amount: 150, key: K1, note: null };
    expect(hold(db, ask)).toMatchObject({ status: "refused" });

    grant(db, { userId: SARA, amount: 50, key: K2, note: null });

    expect(hold(db, ask)).toMatchObject({ status: "done", replayed: false });
  });
});

describe("settling a hold charges the user, at most the amount held", () => {
  test("for the whole amount: one spend line, and nothing stays held", () => {
    const id = placed(60, K1, "Image batch");

    const answer = settle(db, {
      userId: SARA,
      holdId: id,
      amount: 60,
      key: K2,
    });

    expect(answer).toEqual({
      status: "done",
      kind: "settle",
      holdId: id,
      amount: 60,
      givenBack: 0,
      balanceAfter: 40,
      replayed: false,
    });
    expect(stateOf(SARA)).toEqual({
      balance: 40,
      // The line carries the hold's note: what the tokens were held for.
      lines: [
        FIRST_GRANT,
        { kind: "spend", amount: 60, balance_after: 40, note: "Image batch" },
      ],
      holds: [{ amount: 60, state: "settled", note: "Image batch" }],
    });
    expect(getUser(db, SARA)).toMatchObject({ balance: 40, held: 0 });
  });

  test("for less: the part that was used is charged, the rest is free again", () => {
    const id = placed(60, K1);

    const answer = settle(db, {
      userId: SARA,
      holdId: id,
      amount: 45,
      key: K2,
    });

    expect(answer).toMatchObject({
      status: "done",
      amount: 45,
      givenBack: 15,
      balanceAfter: 55,
    });
    expect(getUser(db, SARA)).toMatchObject({ balance: 55, held: 0 });
  });

  test("for more than the hold: refused, and the hold stays open", () => {
    const id = placed(60, K1);

    expect(
      settle(db, { userId: SARA, holdId: id, amount: 61, key: K2 }),
    ).toEqual({ status: "invalid", reason: "over" });
    expect(stateOf(SARA)).toMatchObject({
      balance: 100,
      holds: [{ state: "open" }],
    });
  });

  test("a settle never fails for lack of tokens: what is held cannot be spent meanwhile", () => {
    const id = placed(60, K1);
    spend(db, { userId: SARA, amount: 40, key: K2, note: null });

    expect(
      settle(db, { userId: SARA, holdId: id, amount: 60, key: K3 }),
    ).toMatchObject({ status: "done", balanceAfter: 0 });
  });

  test("a hold is settled once: another settle or a release finds it closed", () => {
    const id = placed(60, K1);
    settle(db, { userId: SARA, holdId: id, amount: 20, key: K2 });

    expect(
      settle(db, { userId: SARA, holdId: id, amount: 20, key: K3 }),
    ).toEqual({ status: "closed", state: "settled" });
    expect(release(db, { userId: SARA, holdId: id, key: K4 })).toEqual({
      status: "closed",
      state: "settled",
    });
    expect(stateOf(SARA).balance).toBe(80);
  });
});

describe("releasing a hold gives the tokens back", () => {
  test("no history line, and the tokens can be spent again", () => {
    const id = placed(60, K1);

    expect(release(db, { userId: SARA, holdId: id, key: K2 })).toEqual({
      status: "done",
      kind: "release",
      holdId: id,
      amount: 60,
      replayed: false,
    });
    expect(stateOf(SARA)).toEqual({
      balance: 100,
      lines: [FIRST_GRANT],
      holds: [{ amount: 60, state: "released", note: null }],
    });
    expect(
      spend(db, { userId: SARA, amount: 100, key: K3, note: null }),
    ).toMatchObject({ status: "done", balanceAfter: 0 });
  });

  test("a released hold cannot be settled", () => {
    const id = placed(60, K1);
    release(db, { userId: SARA, holdId: id, key: K2 });

    expect(
      settle(db, { userId: SARA, holdId: id, amount: 10, key: K3 }),
    ).toEqual({ status: "closed", state: "released" });
    expect(stateOf(SARA).balance).toBe(100);
  });
});

describe("the same request sent twice does its work once", () => {
  test("a hold placed twice with one key is one hold", () => {
    const ask = { userId: SARA, amount: 60, key: K1, note: null };
    const first = hold(db, ask);
    const second = hold(db, ask);

    expect(second).toEqual({ ...first, replayed: true });
    expect(stateOf(SARA).holds).toHaveLength(1);
  });

  test("a settle sent twice charges once, and the second gets the first answer even after the balance has changed", () => {
    const id = placed(60, K1);
    const ask = { userId: SARA, holdId: id, amount: 45, key: K2 };
    const first = settle(db, ask);
    grant(db, { userId: SARA, amount: 500, key: K3, note: null });

    const second = settle(db, ask);

    expect(second).toEqual({ ...first, replayed: true });
    expect(second).toMatchObject({ balanceAfter: 55 });
    expect(stateOf(SARA).balance).toBe(555);
  });

  test("a release sent twice gets the first answer again", () => {
    const id = placed(60, K1);
    const ask = { userId: SARA, holdId: id, key: K2 };
    const first = release(db, ask);

    expect(release(db, ask)).toEqual({ ...first, replayed: true });
  });
});

describe("a key exists once per user, whatever it was used for", () => {
  const reused = { status: "invalid", reason: "key_reused" };

  test("the key of a hold cannot come back as a spend, a grant, another hold, a settle or a release", () => {
    const id = placed(60, K1);

    expect(
      spend(db, { userId: SARA, amount: 60, key: K1, note: null }),
    ).toEqual(reused);
    expect(
      grant(db, { userId: SARA, amount: 60, key: K1, note: null }),
    ).toEqual(reused);
    expect(hold(db, { userId: SARA, amount: 10, key: K1, note: null })).toEqual(
      reused,
    );
    expect(
      settle(db, { userId: SARA, holdId: id, amount: 60, key: K1 }),
    ).toEqual(reused);
    expect(release(db, { userId: SARA, holdId: id, key: K1 })).toEqual(reused);
    expect(stateOf(SARA)).toMatchObject({
      balance: 100,
      holds: [{ state: "open" }],
    });
  });

  test("the key of a spend cannot place a hold", () => {
    spend(db, { userId: SARA, amount: 10, key: K1, note: null });

    expect(hold(db, { userId: SARA, amount: 10, key: K1, note: null })).toEqual(
      reused,
    );
  });

  test("the key of a settle cannot come back as a plain spend of the same amount, or with another amount", () => {
    const id = placed(60, K1);
    settle(db, { userId: SARA, holdId: id, amount: 45, key: K2 });

    expect(
      spend(db, { userId: SARA, amount: 45, key: K2, note: null }),
    ).toEqual(reused);
    expect(
      settle(db, { userId: SARA, holdId: id, amount: 44, key: K2 }),
    ).toEqual(reused);
    expect(stateOf(SARA).balance).toBe(55);
  });

  test("the key of a release cannot settle another hold", () => {
    const first = placed(30, K1);
    const second = placed(30, K2);
    release(db, { userId: SARA, holdId: first, key: K3 });

    expect(
      settle(db, { userId: SARA, holdId: second, amount: 30, key: K3 }),
    ).toEqual(reused);
    expect(release(db, { userId: SARA, holdId: second, key: K3 })).toEqual(
      reused,
    );
  });

  test("the same key for Sara and for Omar are two holds", () => {
    grant(db, { userId: OMAR, amount: 50, key: K5, note: null });

    expect(
      hold(db, { userId: SARA, amount: 10, key: K1, note: null }),
    ).toMatchObject({ status: "done", replayed: false });
    expect(
      hold(db, { userId: OMAR, amount: 10, key: K1, note: null }),
    ).toMatchObject({ status: "done", replayed: false });
  });
});

describe("more about keys and holds", () => {
  const reused = { status: "invalid", reason: "key_reused" };

  test("the key of a grant cannot settle or release a hold, and a settle's key cannot release it", () => {
    const id = placed(60, K1);
    const other = placed(10, K2);

    // "key-00000000" is the key of Sara's first grant.
    expect(
      settle(db, { userId: SARA, holdId: id, amount: 60, key: "key-00000000" }),
    ).toEqual(reused);
    expect(
      release(db, { userId: SARA, holdId: id, key: "key-00000000" }),
    ).toEqual(reused);

    settle(db, { userId: SARA, holdId: id, amount: 60, key: K3 });
    expect(release(db, { userId: SARA, holdId: other, key: K3 })).toEqual(
      reused,
    );
  });

  test("a hold sent again after it was closed still gets its first answer", () => {
    const ask = { userId: SARA, amount: 60, key: K1, note: null };
    const first = hold(db, ask);
    release(db, { userId: SARA, holdId: 1, key: K2 });

    expect(hold(db, ask)).toEqual({ ...first, replayed: true });
    expect(stateOf(SARA).holds).toHaveLength(1);
  });

  test("a grant goes through while tokens are held, and only the free tokens grow", () => {
    placed(60, K1);

    expect(
      grant(db, { userId: SARA, amount: 50, key: K2, note: null }),
    ).toMatchObject({ status: "done", balanceAfter: 150 });
    expect(getUser(db, SARA)).toMatchObject({ balance: 150, held: 60 });
  });

  test("a settled hold whose spend line is missing is a fault, and it is loud", () => {
    // Made by hand: the rules never leave a settled hold without its line.
    db.prepare(
      `INSERT INTO holds (user_id, amount, state, idempotency_key, closing_key, created_at)
       VALUES (?, 10, 'settled', ?, ?, '2026-12-29T00:00:00.000Z')`,
    ).run(SARA, K1, K2);

    expect(() =>
      spend(db, { userId: SARA, amount: 10, key: K2, note: null }),
    ).toThrow(/no spend line/);
  });

  test("settling a hold whose user is gone is a fault, and it is loud: nothing is closed or charged", () => {
    hold(db, { userId: SARA, amount: 50, key: K1, note: null });
    // Made by hand, with the database's own rule switched off: it refuses
    // removing a user that still has lines and holds.
    db.pragma("foreign_keys = OFF");
    db.prepare("DELETE FROM users WHERE id = ?").run(SARA);

    expect(() =>
      settle(db, { userId: SARA, holdId: 1, amount: 10, key: K2 }),
    ).toThrow(/has a hold but does not exist/);
    expect(db.prepare("SELECT state FROM holds WHERE id = 1").get()).toEqual({
      state: "open",
    });
    expect(
      db
        .prepare(
          "SELECT count(*) AS spends FROM transactions WHERE kind = 'spend'",
        )
        .get(),
    ).toEqual({ spends: 0 });
  });
});

describe("a request that is not well made is refused, and nothing is written", () => {
  test("an amount, a key or a note that is not valid, or a user that does not exist", () => {
    const ask = { userId: SARA, amount: 10, key: K1, note: null };

    expect(hold(db, { ...ask, amount: 0 })).toEqual({
      status: "invalid",
      reason: "amount",
    });
    expect(hold(db, { ...ask, key: "short" })).toEqual({
      status: "invalid",
      reason: "key",
    });
    expect(hold(db, { ...ask, note: "x".repeat(61) })).toEqual({
      status: "invalid",
      reason: "note",
    });
    expect(hold(db, { ...ask, userId: 999 })).toEqual({
      status: "invalid",
      reason: "user",
    });
    expect(stateOf(SARA).holds).toEqual([]);
  });

  test("settling or releasing without a key, or with an amount that is not valid", () => {
    const id = placed(60, K1);

    expect(
      settle(db, { userId: SARA, holdId: id, amount: 10, key: null }),
    ).toEqual({ status: "invalid", reason: "key" });
    expect(
      settle(db, { userId: SARA, holdId: id, amount: 0, key: K2 }),
    ).toEqual({
      status: "invalid",
      reason: "amount",
    });
    expect(release(db, { userId: SARA, holdId: id, key: null })).toEqual({
      status: "invalid",
      reason: "key",
    });
  });

  test("a hold that does not exist, or that belongs to another user", () => {
    const id = placed(60, K1);
    const noHold = { status: "invalid", reason: "hold" };

    expect(
      settle(db, { userId: SARA, holdId: 999, amount: 10, key: K2 }),
    ).toEqual(noHold);
    expect(
      settle(db, { userId: OMAR, holdId: id, amount: 10, key: K2 }),
    ).toEqual(noHold);
    expect(release(db, { userId: OMAR, holdId: id, key: K2 })).toEqual(noHold);
    expect(stateOf(SARA).holds).toEqual([
      { amount: 60, state: "open", note: null },
    ]);
  });
});

describe("holds and the check", () => {
  test("after holds, settles and releases every balance still matches its history", () => {
    const first = placed(60, K1);
    const second = placed(30, K2);
    settle(db, { userId: SARA, holdId: first, amount: 45, key: K3 });
    release(db, { userId: SARA, holdId: second, key: K4 });
    placed(20, K5);

    expect(checkBalances(db)).toMatchObject({ lines: 2, mismatches: [] });
  });
});

describe("reading the open holds", () => {
  test("one user's open holds, newest first, without their keys", () => {
    const first = placed(10, K1, "First");
    const second = placed(20, K2, "Second");
    const third = placed(30, K3);
    release(db, { userId: SARA, holdId: second, key: K4 });

    const page = listOpenHolds(db, { userId: SARA, page: 1 });

    expect(page.total).toBe(2);
    expect(page.rows.map((row) => row.id)).toEqual([third, first]);
    expect(page.rows[1]).toEqual({
      id: first,
      amount: 10,
      note: "First",
      createdAt: expect.any(String) as string,
    });
  });

  test("a user with no holds has an empty list and nothing held", () => {
    expect(listOpenHolds(db, { userId: OMAR, page: 1 }).rows).toEqual([]);
    expect(getUser(db, OMAR)).toMatchObject({ held: 0 });
  });
});
