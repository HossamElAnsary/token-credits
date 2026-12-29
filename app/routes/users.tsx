import { Link } from "react-router";

import { PageHeading, Panel } from "~/components/Panel";
import { Pager } from "~/components/Pager";
import { NUMBER, RowHeader, Rows, Table, Td, Th } from "~/components/Table";
import { When } from "~/components/When";
import { db } from "~/server/db.server";
import { signed, tokens } from "~/ui/format";
import { listUsers } from "~/database/reads";
import { parsePage } from "~/tokens/checks";

import type { Route } from "./+types/users";

export function loader({ url }: Route.LoaderArgs) {
  return listUsers(db, parsePage(url.searchParams.get("page")));
}

export default function Users({ loaderData: page }: Route.ComponentProps) {
  return (
    <>
      <PageHeading title="Users">
        {tokens(page.total)} users. Open one to grant or spend tokens.
      </PageHeading>
      <Panel>
        <Table className="min-w-[560px]">
          <thead>
            <tr>
              <Th className="w-[24%]">User</Th>
              <Th className="w-[18%] text-right">Balance</Th>
              <Th className="w-[40%]">Last activity</Th>
              <Th className="w-[18%]" />
            </tr>
          </thead>
          <Rows>
            {page.rows.map((user) => (
              <tr key={user.id}>
                <RowHeader>{user.name}</RowHeader>
                <Td className={`${NUMBER} text-right`}>
                  {tokens(user.balance)}
                </Td>
                <Td className="text-stone">
                  {user.last ? (
                    <>
                      <When iso={user.last.createdAt} /> ·{" "}
                      {user.last.kind === "grant" ? "Grant" : "Spend"}{" "}
                      {signed(user.last.kind, user.last.amount)}
                    </>
                  ) : (
                    "No activity yet"
                  )}
                </Td>
                <Td className="text-right">
                  <Link
                    to={`/users/${user.id}`}
                    aria-label={`Open ${user.name}`}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-line bg-surface px-4.5 text-sm font-medium no-underline"
                  >
                    Open
                  </Link>
                </Td>
              </tr>
            ))}
          </Rows>
        </Table>
        <Pager page={page} noun="Users" label="Pages of users" />
      </Panel>
    </>
  );
}
