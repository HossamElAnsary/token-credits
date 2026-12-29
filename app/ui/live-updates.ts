// Live updates, the browser's half. The page keeps one line open to /changes;
// each "changed" on it makes the page read its data again. The line carries no
// data, so what the page shows always comes from its loaders.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useFetchers, useRevalidator } from "react-router";

/** After the browser gave up on a line, the page opens a new one this much later. */
export const RETRY_MS = 5_000;

/** What the feed needs from a browser; the tests hand in a stand-in. */
type World = {
  /**
   * Opens the line. `onOpen`: the server greeted this line. `onChange`: a
   * "changed". `onDead`: the browser gave up on the line and will not try again.
   */
  connect(handlers: {
    onOpen: () => void;
    onChange: () => void;
    onDead: () => void;
  }): { close: () => void };
  /** Runs the callback after `ms`. Returns how to call it off. */
  later(callback: () => void, ms: number): () => void;
  isVisible(): boolean;
  /** Calls back when the page is hidden or seen again. Returns how to stop. */
  onVisibility(callback: () => void): () => void;
};

/**
 * Counts the reasons to read again. A reason is a "changed" on the line, or
 * the server greeting a line that is not the page's very first: while there
 * was no line, a change may have been missed.
 *
 * A hidden page closes its line and opens it when it is seen again. A browser
 * allows only a few lines to one server, so a dozen open tabs would otherwise
 * block each other; and the host can let the machine sleep.
 */
export function createFeed(world: World) {
  const listeners = new Set<() => void>();
  let count = 0;
  let line: { close: () => void } | null = null;
  // True until the page's first line was greeted, or was lost before that.
  let fresh = true;
  let callOffRetry = () => {};
  let stopWatching = () => {};

  function countOne() {
    count += 1;
    for (const listener of listeners) listener();
  }

  function open() {
    if (line || !world.isVisible()) return;
    line = world.connect({
      onOpen() {
        // The very first greeting: the page was just loaded and is fresh.
        if (!fresh) countOne();
        fresh = false;
      },
      onChange: countOne,
      onDead() {
        // The browser tries again by itself after a dropped line, but not
        // after an error answer from the server. Then the page does.
        line = null;
        fresh = false;
        callOffRetry = world.later(open, RETRY_MS);
      },
    });
  }

  function close() {
    callOffRetry();
    line?.close();
    line = null;
    fresh = false;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        open();
        stopWatching = world.onVisibility(() =>
          world.isVisible() ? open() : close(),
        );
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stopWatching();
          close();
        }
      };
    },
    getCount: () => count,
  };
}

const feed = createFeed({
  connect({ onOpen, onChange, onDead }) {
    const source = new EventSource("/changes");
    source.onmessage = (event) =>
      event.data === "connected" ? onOpen() : onChange();
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) onDead();
    };
    return source;
  },
  later(callback, ms) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
  isVisible: () => document.visibilityState === "visible",
  onVisibility(callback) {
    document.addEventListener("visibilitychange", callback);
    return () => document.removeEventListener("visibilitychange", callback);
  },
});

/**
 * Reads the page's data again whenever the server says something changed,
 * whoever changed it. Used once, in the shell around every screen.
 */
export function useLiveUpdates() {
  const { revalidate } = useRevalidator();
  const changes = useSyncExternalStore(feed.subscribe, feed.getCount, () => 0);
  // While this page's own grant or spend is on its way, wait: that request
  // reads the data again itself when it ends, and a read in the middle would
  // move the balance under the number the page is expecting.
  const busy = useFetchers().length > 0;
  const handled = useRef(0);

  useEffect(() => {
    if (busy || changes === handled.current) return;
    handled.current = changes;
    void revalidate();
  }, [busy, changes, revalidate]);
}
