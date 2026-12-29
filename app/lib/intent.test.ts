import { expect, test } from "vitest";

import { fieldsOf } from "./intent";

const KEY = "key-00000001";

test("a grant, a spend and a hold carry their amount and note", () => {
  expect(
    fieldsOf({ kind: "spend", amount: 30, note: "Images", key: KEY }),
  ).toEqual({ kind: "spend", amount: "30", note: "Images", key: KEY });
  expect(fieldsOf({ kind: "hold", amount: 60, note: null, key: KEY })).toEqual({
    kind: "hold",
    amount: "60",
    note: "",
    key: KEY,
  });
});

test("a settle carries its hold and the amount to charge, a release only its hold", () => {
  const hold = { id: 7, amount: 60, note: null, createdAt: "2026-12-29" };

  expect(fieldsOf({ kind: "settle", hold, key: KEY }, 45)).toEqual({
    kind: "settle",
    hold: "7",
    amount: "45",
    key: KEY,
  });
  expect(fieldsOf({ kind: "release", hold, key: KEY })).toEqual({
    kind: "release",
    hold: "7",
    amount: "",
    key: KEY,
  });
});
