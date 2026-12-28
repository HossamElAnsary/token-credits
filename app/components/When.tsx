import { useSyncExternalStore } from "react";

// "28 Dec, 10:15". The locale is fixed so every reader sees the same shape.
function write(iso: string, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

// Nothing to subscribe to: the answer only differs between the server (and the
// browser's first render, which must match it) and every render after that.
const never = () => () => {};

/**
 * A moment, shown in the reader's own time zone. The server does not know that
 * zone, so it writes the time in UTC; once the page is live in the browser the
 * same component writes it again in the browser's zone.
 */
export function When({ iso }: { iso: string }) {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <time dateTime={iso} className="whitespace-nowrap">
      {write(iso, inBrowser ? undefined : "UTC")}
    </time>
  );
}
