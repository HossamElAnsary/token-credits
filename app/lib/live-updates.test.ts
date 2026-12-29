import { expect, test } from "vitest";

import { RETRY_MS, createFeed } from "./live-updates";

/** A stand-in for the browser: its lines to the server, its clock, and whether the page is seen. */
function fakeBrowser() {
  const lines: {
    onOpen: () => void;
    onChange: () => void;
    onDead: () => void;
    closed: boolean;
  }[] = [];
  const later: { run: () => void; ms: number; cancelled: boolean }[] = [];
  let visible = true;
  let onVisibility = () => {};

  return {
    lines,
    later,
    show(now: boolean) {
      visible = now;
      onVisibility();
    },
    world: {
      connect(handlers: {
        onOpen: () => void;
        onChange: () => void;
        onDead: () => void;
      }) {
        const line = { ...handlers, closed: false };
        lines.push(line);
        return { close: () => void (line.closed = true) };
      },
      later(run: () => void, ms: number) {
        const timer = { run, ms, cancelled: false };
        later.push(timer);
        return () => void (timer.cancelled = true);
      },
      isVisible: () => visible,
      onVisibility(callback: () => void) {
        onVisibility = callback;
        return () => void (onVisibility = () => {});
      },
    },
  };
}

test("a change on the line is counted, and the page is told", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  let told = 0;
  feed.subscribe(() => told++);

  browser.lines[0]?.onChange();

  expect(feed.getCount()).toBe(1);
  expect(told).toBe(1);
});

test("the first opening counts nothing: the page is fresh", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  feed.subscribe(() => {});

  browser.lines[0]?.onOpen();

  expect(feed.getCount()).toBe(0);
});

test("an opening after a drop counts: a change may have been missed", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  feed.subscribe(() => {});
  browser.lines[0]?.onOpen();

  // The browser connects again by itself after a drop.
  browser.lines[0]?.onOpen();

  expect(feed.getCount()).toBe(1);
});

test("a hidden page closes its line, and reads again when it is seen again", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  feed.subscribe(() => {});
  browser.lines[0]?.onOpen();

  browser.show(false);
  expect(browser.lines[0]?.closed).toBe(true);

  browser.show(true);
  expect(browser.lines).toHaveLength(2);
  browser.lines[1]?.onOpen();
  expect(feed.getCount()).toBe(1);
});

test("a page that starts hidden opens no line until it is seen", () => {
  const browser = fakeBrowser();
  browser.show(false);
  const feed = createFeed(browser.world);
  feed.subscribe(() => {});
  expect(browser.lines).toHaveLength(0);

  browser.show(true);

  expect(browser.lines).toHaveLength(1);
});

test("when the last listener leaves, the line is closed", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  const leave = feed.subscribe(() => {});

  leave();

  expect(browser.lines[0]?.closed).toBe(true);
  browser.show(true);
  expect(browser.lines).toHaveLength(1);
});

test("a line the browser gave up on is opened again after a while, and counts", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  feed.subscribe(() => {});

  // The server answered with an error: the browser does not try again itself.
  browser.lines[0]?.onDead();
  expect(browser.lines).toHaveLength(1);
  expect(browser.later[0]?.ms).toBe(RETRY_MS);

  browser.later[0]?.run();
  expect(browser.lines).toHaveLength(2);
  // Not the fresh page any more: a change may have been missed meanwhile.
  browser.lines[1]?.onOpen();
  expect(feed.getCount()).toBe(1);
});

test("a hidden page does not try again; it waits until it is seen", () => {
  const browser = fakeBrowser();
  const feed = createFeed(browser.world);
  feed.subscribe(() => {});
  browser.lines[0]?.onDead();

  browser.show(false);

  expect(browser.later[0]?.cancelled).toBe(true);
  browser.show(true);
  expect(browser.lines).toHaveLength(2);
});
