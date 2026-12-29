// The rate limiter of the hosted demo: so many grants and spends per address
// per minute. The demo is public and has no login, so the address is all
// there is to count by.
//
// It is switched on by a setting, RATE_LIMIT_PER_MINUTE, which the host's
// file (fly.toml) gives. Without the setting there is no limit: on your own
// machine you can send as many requests as you like.
//
// The counts live in this server's memory. That is enough for one copy of
// the server; two copies would each count on their own.

type Limiter = {
  /** Seconds this address must wait. 0 means go, and the request is counted. */
  take(address: string, now: number): number;
  /** How many addresses are remembered right now. */
  remembered(): number;
};

/**
 * At most `limit` requests per address in any stretch of `windowMs`.
 * It remembers when each counted request came, and forgets one once it is
 * `windowMs` old: no stretch of a minute ever holds more than the limit.
 */
export function createLimiter(options: {
  limit: number;
  windowMs: number;
}): Limiter {
  const { limit, windowMs } = options;
  const seen = new Map<string, number[]>();
  let lastSweep = -Infinity;

  // Addresses that went quiet would stay in memory for ever otherwise.
  function sweep(now: number) {
    if (now - lastSweep < windowMs) return;
    lastSweep = now;
    for (const [address, times] of seen) {
      const newest = times[times.length - 1];
      if (newest === undefined || now - newest >= windowMs) {
        seen.delete(address);
      }
    }
  }

  return {
    take(address, now) {
      sweep(now);
      const times = (seen.get(address) ?? []).filter(
        (time) => now - time < windowMs,
      );
      seen.set(address, times);

      const oldest = times[0];
      if (times.length >= limit && oldest !== undefined) {
        // Free again when the oldest counted request leaves the window.
        return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      }
      times.push(now);
      return 0;
    },
    remembered: () => seen.size,
  };
}

/**
 * The visitor's address. The host's proxy puts it in this header; a request
 * that did not come through the proxy has none, and all of those share one count.
 */
export function addressOf(request: Request): string {
  return request.headers.get("Fly-Client-IP")?.trim() || "unknown";
}

/** The setting as a number, or null for "no limit". Anything else stops the server: a limit that silently is not there would be worse. */
export function readLimit(setting: string | undefined): number | null {
  if (setting === undefined || setting === "") return null;
  if (!/^[1-9][0-9]*$/.test(setting)) {
    throw new Error(
      `RATE_LIMIT_PER_MINUTE must be a whole number above zero, got "${setting}"`,
    );
  }
  return Number(setting);
}

const perMinute = readLimit(process.env.RATE_LIMIT_PER_MINUTE);
const limiter =
  perMinute === null
    ? null
    : createLimiter({ limit: perMinute, windowMs: 60_000 });

/** Seconds this request's sender must wait before the next grant or spend; 0 means go. */
export function secondsToWait(request: Request): number {
  return limiter ? limiter.take(addressOf(request), Date.now()) : 0;
}
