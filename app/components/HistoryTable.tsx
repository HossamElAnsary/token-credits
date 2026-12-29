import { Link } from "react-router";

import { signed, tokens } from "~/ui/format";
import type { Line } from "~/database/reads";

import { NUMBER, RowHeader, Rows, Table, Td, Th } from "./Table";
import { When } from "./When";

type Props = {
  lines: Line[];
  /** The Transactions screen shows whose line it is; one user's page does not need to. */
  withUser: boolean;
};

/** The history: one row per grant or charged spend, newest first. */
export function HistoryTable({ lines, withUser }: Props) {
  if (lines.length === 0) {
    return (
      <p className="text-sm text-stone">
        No transactions yet. Grant tokens to start.
      </p>
    );
  }

  return (
    <Table className={withUser ? "min-w-[640px]" : "min-w-[480px]"}>
      <thead>
        <tr>
          <Th className={withUser ? "w-[10%]" : "w-[24%]"}>When</Th>
          {withUser && <Th className="w-[14%]">User</Th>}
          <Th className={withUser ? "w-[12%]" : "w-[13%]"}>What</Th>
          <Th className={`text-right ${withUser ? "w-[14%]" : "w-[16%]"}`}>
            Amount
          </Th>
          <Th className={`text-right ${withUser ? "w-[20%]" : "w-[24%]"}`}>
            Balance after
          </Th>
          <Th className={withUser ? "w-[30%]" : "w-[23%]"}>Note</Th>
        </tr>
      </thead>
      <Rows>
        {lines.map((line) => (
          <tr key={line.id}>
            <Td className={NUMBER}>
              <When iso={line.createdAt} />
            </Td>
            {withUser && (
              <RowHeader>
                <Link to={`/users/${line.userId}`}>{line.userName}</Link>
              </RowHeader>
            )}
            <Td>{line.kind === "grant" ? "Grant" : "Spend"}</Td>
            <Td
              className={`${NUMBER} text-right ${line.kind === "grant" ? "text-done" : ""}`}
            >
              {signed(line.kind, line.amount)}
            </Td>
            <Td className={`${NUMBER} text-right`}>
              {tokens(line.balanceAfter)}
            </Td>
            <Td className="text-stone">{line.note}</Td>
          </tr>
        ))}
      </Rows>
    </Table>
  );
}
