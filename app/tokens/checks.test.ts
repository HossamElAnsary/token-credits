import { expect, test } from "vitest";

import { cleanNote, isKey, parseAmount } from "./checks";

test.each([
  ["30", 30],
  [" 30 ", 30],
  ["030", 30],
  ["1", 1],
  ["1000000", 1_000_000],
])("parseAmount(%j) is %i", (text, amount) => {
  expect(parseAmount(text)).toBe(amount);
});

test.each([
  "",
  " ",
  "0",
  "-5",
  "+5",
  "2.5",
  "1e3",
  "1,000",
  "٣٠",
  "1000001",
  "12345678",
  "abc",
  "30 tokens",
  "0x1F",
])("parseAmount(%j) is refused", (text) => {
  expect(parseAmount(text)).toBeNull();
});

test("a key is 8 to 128 letters, digits, dashes or underscores", () => {
  expect(isKey("3f0e9c1a-58d2-4b7a-9d55-0a1b2c3d4e5f")).toBe(true);
  expect(isKey("12345678")).toBe(true);
  expect(isKey("x".repeat(128))).toBe(true);

  for (const bad of [
    null,
    undefined,
    "",
    "short",
    "has space 1",
    "x".repeat(129),
    12345678,
    "key\n0000001",
  ]) {
    expect(isKey(bad)).toBe(false);
  }
});

test("a note is trimmed, and an empty one is no note", () => {
  expect(cleanNote("  Image generation ")).toBe("Image generation");
  expect(cleanNote("   ")).toBeNull();
  expect(cleanNote("")).toBeNull();
  expect(cleanNote(null)).toBeNull();
  expect(cleanNote(undefined)).toBeNull();
  expect(cleanNote(42)).toBeNull();
});
