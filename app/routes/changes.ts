import { isClosing, subscribe } from "~/server/changes.server";

/** A quiet line sends a sign of life this often, so no proxy on the way closes it as idle. */
export const HEARTBEAT_MS = 25_000;

const encoder = new TextEncoder();

// No screen of its own: every open page keeps one line to this address
// (server-sent events) and is told "changed" after each grant or spend. The
// page then reads its data again; the line itself carries no data.
export function loader({ request }: { request: Request }) {
  // A browser whose line was just ended comes straight back. A server that is
  // stopping must not take it in again: the page would be told "open", read
  // its data, and find the door closed. "Connection: close" also ends the
  // connection itself; otherwise the browser keeps asking on it, the stopping
  // server keeps answering, and neither the server ends nor the page reaches
  // the next one.
  if (isClosing()) {
    return new Response(null, {
      status: 503,
      headers: { Connection: "close" },
    });
  }

  // Stops listening and the sign of life. Safe to call twice.
  let letGo = () => {};

  const line = new ReadableStream<Uint8Array>({
    start(controller) {
      const say = (text: string) => controller.enqueue(encoder.encode(text));
      let open = true;
      const end = () => {
        if (!open) return;
        letGo();
        controller.close();
      };

      // The greeting. The page counts a line as open only once it has this.
      say("data: connected\n\n");
      const stopListening = subscribe((message) =>
        // "closing": the server is stopping and must not wait for this line.
        message === "changed" ? say("data: changed\n\n") : end(),
      );
      const beat = setInterval(() => say(": still here\n\n"), HEARTBEAT_MS);

      letGo = () => {
        open = false;
        clearInterval(beat);
        stopListening();
      };
      // The browser closed the page, or the line dropped.
      request.signal.addEventListener("abort", end);
    },
    cancel() {
      letGo();
    },
  });

  return new Response(line, {
    headers: {
      "Content-Type": "text/event-stream",
      // "no-transform": the server's compression would otherwise collect the
      // events and send them late.
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
