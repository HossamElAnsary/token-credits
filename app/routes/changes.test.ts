import { afterEach, expect, test, vi } from "vitest";

import { announce, hangUpAll, listening } from "~/server/changes.server";

import { HEARTBEAT_MS, loader } from "./changes";

const decoder = new TextDecoder();

function open() {
  const leave = new AbortController();
  const request = new Request("http://app.test/changes", {
    signal: leave.signal,
  });
  const response = loader({ request });
  // A refused line has no body; reading it gives "done" at once.
  const reader = (
    response.body ?? new ReadableStream<Uint8Array>()
  ).getReader();
  const next = async () => decoder.decode((await reader.read()).value);
  return { response, reader, next, leave };
}

afterEach(() => {
  vi.useRealTimers();
});

test("the line is an event stream that nothing on the way may hold back", () => {
  const { response, leave } = open();

  expect(response.headers.get("Content-Type")).toBe("text/event-stream");
  // "no-transform" keeps the server's compression from collecting the events.
  expect(response.headers.get("Cache-Control")).toBe("no-cache, no-transform");
  leave.abort();
});

test("it says 'changed' after an announcement", async () => {
  const { next, leave } = open();
  // The greeting: the page counts a line as open only once it has this.
  expect(await next()).toBe("data: connected\n\n");

  announce();

  expect(await next()).toBe("data: changed\n\n");
  leave.abort();
});

test("when the browser leaves, the line is closed and nobody listens any more", async () => {
  const { reader, next, leave } = open();
  await next();
  expect(listening()).toBe(1);

  leave.abort();

  expect(listening()).toBe(0);
  expect((await reader.read()).done).toBe(true);
});

test("a quiet line sends a sign of life, so nothing on the way closes it", async () => {
  vi.useFakeTimers();
  const { next, leave } = open();
  await next();

  vi.advanceTimersByTime(HEARTBEAT_MS);

  expect(await next()).toBe(": still here\n\n");
  leave.abort();
});

test("when the server stops, every line ends, so the server is not kept waiting", async () => {
  const first = open();
  const second = open();
  await first.next();
  await second.next();

  hangUpAll();

  expect(listening()).toBe(0);
  expect((await first.reader.read()).done).toBe(true);
  expect((await second.reader.read()).done).toBe(true);
  // The browser going away afterwards must not fail on a line already ended.
  first.leave.abort();

  // And a browser that comes straight back gets no line from a server that
  // is stopping: it must wait for the next one.
  const late = open();
  expect(late.response.status).toBe(503);
  // Without this the browser keeps its old connection to the stopping server,
  // asks on it again and again, and never reaches the next one.
  expect(late.response.headers.get("Connection")).toBe("close");
  expect(listening()).toBe(0);
});
