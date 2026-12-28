import Database from "better-sqlite3";

import type { Route } from "./+types/home";

// THROWAWAY (plan, Task 1 step 8): proves that better-sqlite3 loads in the dev
// server and in the built server. Replaced by a redirect to /users in Task 7.
export function loader() {
  const db = new Database(":memory:");
  const row = db
    .prepare("select 1 as one, sqlite_version() as version")
    .get() as {
    one: number;
    version: string;
  };
  db.close();
  return row;
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <p>
      sqlite says {loaderData.one} (version {loaderData.version})
    </p>
  );
}
