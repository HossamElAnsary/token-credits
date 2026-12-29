import { expect, test } from "vitest";

import { addressOf, createLimiter, readLimit } from "./rate-limit.server";

const MINUTE = 60_000;

test("up to the limit goes through, the next one must wait", () => {
  const limiter = createLimiter({ limit: 3, windowMs: MINUTE });

  expect(limiter.take("a", 0)).toBe(0);
  expect(limiter.take("a", 1_000)).toBe(0);
  expect(limiter.take("a", 2_000)).toBe(0);
  // The oldest request leaves the minute at 60 s: 57 s from now.
  expect(limiter.take("a", 3_000)).toBe(57);
});

test("once the oldest request is a minute old, one more goes through", () => {
  const limiter = createLimiter({ limit: 3, windowMs: MINUTE });
  for (const at of [0, 1_000, 2_000]) limiter.take("a", at);

  expect(limiter.take("a", 59_999)).toBe(1);
  expect(limiter.take("a", 60_000)).toBe(0);
});

test("a request that was turned away is not counted", () => {
  const limiter = createLimiter({ limit: 3, windowMs: MINUTE });
  for (const at of [0, 1_000, 2_000]) limiter.take("a", at);
  limiter.take("a", 3_000);
  limiter.take("a", 4_000);

  // Only the request of second 0 has left; the two turned away took no place.
  expect(limiter.take("a", 60_000)).toBe(0);
  expect(limiter.take("a", 60_500)).toBe(1);
});

test("each address has its own count", () => {
  const limiter = createLimiter({ limit: 1, windowMs: MINUTE });

  expect(limiter.take("a", 0)).toBe(0);
  expect(limiter.take("b", 0)).toBe(0);
  expect(limiter.take("a", 1)).toBe(60);
});

test("an address that went quiet is forgotten", () => {
  const limiter = createLimiter({ limit: 3, windowMs: MINUTE });
  limiter.take("a", 0);
  limiter.take("b", 30_000);
  expect(limiter.remembered()).toBe(2);

  // A minute after "a" was last seen, the next request by anyone clears it.
  limiter.take("c", 61_000);

  expect(limiter.remembered()).toBe(2); // b and c
});

test("the address comes from the header the host's proxy sets", () => {
  const behindProxy = new Request("http://app.test/users/1", {
    headers: { "Fly-Client-IP": "203.0.113.7" },
  });
  const direct = new Request("http://app.test/users/1");

  expect(addressOf(behindProxy)).toBe("203.0.113.7");
  // No proxy in front: everyone shares one count.
  expect(addressOf(direct)).toBe("unknown");
});

test("the limit is read from the setting, and no setting means no limit", () => {
  expect(readLimit(undefined)).toBeNull();
  expect(readLimit("")).toBeNull();
  expect(readLimit("30")).toBe(30);
});

test("a setting that is not a whole number above zero stops the server", () => {
  for (const bad of ["0", "-5", "2.5", "thirty", " 30"]) {
    expect(() => readLimit(bad)).toThrow(/RATE_LIMIT_PER_MINUTE/);
  }
});
