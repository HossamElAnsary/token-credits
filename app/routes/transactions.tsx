import { Form, useSubmit } from "react-router";

import { Arrow } from "~/components/Arrow";
import { HistoryTable } from "~/components/HistoryTable";
import { PageHeading, Panel } from "~/components/Panel";
import { Pager } from "~/components/Pager";
import { db } from "~/db.server";
import {
  listTransactions,
  listUserNames,
  parseId,
  parsePage,
} from "~/tokens/read";

import type { Route } from "./+types/transactions";

export function loader({ url }: Route.LoaderArgs) {
  const users = listUserNames(db);
  // An id that no user has (or no id) means "All users", in the list and in
  // the filter alike.
  const asked = parseId(url.searchParams.get("user"));
  const userId = users.some((user) => user.id === asked) ? asked : null;

  return {
    users,
    userId,
    page: listTransactions(db, {
      userId: userId ?? undefined,
      page: parsePage(url.searchParams.get("page")),
    }),
  };
}

export default function Transactions({ loaderData }: Route.ComponentProps) {
  const { users, userId, page } = loaderData;
  const submit = useSubmit();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Transactions">
          Every grant and charged spend of every user, newest first.
        </PageHeading>
        {/* A GET form: the choice goes into the address (?user=3), so it can be
            linked and survives a reload. The form has no "page" field, so a
            new choice starts at the first page. */}
        <Form
          method="get"
          onChange={(event) => submit(event.currentTarget)}
          className="flex min-w-[220px] flex-col gap-2"
        >
          <label htmlFor="who" className="text-hint text-stone">
            User
          </label>
          <div className="relative">
            <select
              id="who"
              name="user"
              // The address decides what is chosen. The key makes React build
              // the list again when that changes, for example on "Back".
              key={userId ?? "all"}
              defaultValue={userId ?? ""}
              className="h-12 w-full appearance-none rounded-full border border-line bg-surface pr-12 pl-4.5 text-control"
            >
              <option value="">All users</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute inset-y-0 right-4.5 flex items-center">
              <Arrow to="down" />
            </span>
          </div>
        </Form>
      </div>
      <Panel>
        <HistoryTable lines={page.rows} withUser />
        <Pager page={page} noun="Lines" label="Pages of transactions" />
      </Panel>
    </>
  );
}
