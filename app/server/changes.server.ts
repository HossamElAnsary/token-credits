// Live updates, the server's half: who wants to hear that something changed.
// The action announces after a grant or a spend was written; every open line
// to a browser (app/routes/changes.ts) listens.
//
// The listeners are in this server's memory, so this works with one copy of
// the server. Two copies would each know only their own browsers.

/** "changed": a balance or a history changed. "closing": the server is stopping. */
type Message = "changed" | "closing";
type Listener = (message: Message) => void;

const listeners = new Set<Listener>();

/** Starts listening. The function it returns stops it. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function tell(message: Message) {
  for (const listener of [...listeners]) {
    try {
      listener(message);
    } catch {
      // One broken line must not keep the others from hearing it. The line
      // cleans itself up when its browser is gone.
    }
  }
}

/** Tells every listener that a balance or a history changed. It says nothing about what. */
export function announce(): void {
  tell("changed");
}

let closing = false;

/** Ends every open line, and from now on no new one is given: the server is stopping. */
export function hangUpAll(): void {
  closing = true;
  tell("closing");
}

/** True once the server was told to stop. */
export function isClosing(): boolean {
  return closing;
}

/** How many are listening right now. */
export function listening(): number {
  return listeners.size;
}

// The framework's server stops politely: it waits for every open connection
// to finish. A line to a browser never finishes by itself, so with one page
// open, Ctrl-C or the host's stop signal would wait for ever. Ending the lines
// first lets the server go; the browsers connect again to the next one.
// Not in development: that server stops at once anyway.
if (import.meta.env.PROD) {
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      hangUpAll();
      // If nobody else handles the signal, let it do what it does by default.
      if (process.listenerCount(signal) === 0) {
        process.kill(process.pid, signal);
      }
    });
  }
}
