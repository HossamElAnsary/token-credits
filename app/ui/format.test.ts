import { expect, test } from "vitest";

import { signed, tokens } from "./format";

test("a number of tokens is grouped in threes", () => {
  expect(tokens(0)).toBe("0");
  expect(tokens(999)).toBe("999");
  expect(tokens(1000)).toBe("1,000");
  expect(tokens(1_000_000)).toBe("1,000,000");
});

test("a grant shows a plus, a spend shows a real minus sign", () => {
  expect(signed("grant", 100)).toBe("+100");
  expect(signed("spend", 30)).toBe("\u221230");
  expect(signed("spend", 1_000_000)).toBe("\u22121,000,000");
});
