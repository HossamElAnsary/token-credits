import { tokens } from "~/ui/format";
import type { OpenHold, Page } from "~/database/reads";

import { RowButton } from "./Button";
import type { CloseAsk } from "./CloseHoldDialog";
import { Pager } from "./Pager";
import { Panel } from "./Panel";
import { NUMBER, Rows, Table, Td, Th } from "./Table";
import { When } from "./When";

type Props = {
  holds: Page<OpenHold>;
  userName: string;
  /** Called with what the admin chose. Nothing has been sent yet: the confirmation comes next. */
  onAsk: (ask: CloseAsk) => void;
  /** True while an earlier request is on its way or has no answer yet: nothing new can be asked. */
  waiting: boolean;
};

/** One user's open holds, newest first, each with Settle and Release. */
export function HoldsPanel({ holds, userName, onAsk, waiting }: Props) {
  return (
    <Panel>
      <h2 className="text-xl font-medium tracking-[-0.4px]">Open holds</h2>
      <p className="text-sm text-stone">
        Tokens set aside. A settle charges what was used and frees the rest; a
        release frees all of it.
      </p>
      {holds.rows.length === 0 ? (
        <p className="text-sm text-stone">No open holds.</p>
      ) : (
        <Table className="min-w-[480px]">
          <thead>
            <tr>
              <Th className="w-[24%]">When</Th>
              <Th className="w-[14%] text-right">Amount</Th>
              <Th className="w-[26%]">What for</Th>
              <Th className="w-[36%]" />
            </tr>
          </thead>
          <Rows>
            {holds.rows.map((hold) => (
              <tr key={hold.id}>
                <Td className={NUMBER}>
                  <When iso={hold.createdAt} />
                </Td>
                <Td className={`${NUMBER} text-right`}>
                  {tokens(hold.amount)}
                </Td>
                <Td className="text-stone">{hold.note}</Td>
                <Td>
                  <div className="flex justify-end gap-2">
                    <RowButton
                      type="button"
                      disabled={waiting}
                      aria-label={`Settle the hold of ${tokens(hold.amount)}`}
                      onClick={() => onAsk({ kind: "settle", hold })}
                    >
                      Settle
                    </RowButton>
                    <RowButton
                      type="button"
                      disabled={waiting}
                      aria-label={`Release the hold of ${tokens(hold.amount)}`}
                      onClick={() => onAsk({ kind: "release", hold })}
                    >
                      Release
                    </RowButton>
                  </div>
                </Td>
              </tr>
            ))}
          </Rows>
        </Table>
      )}
      <Pager
        page={holds}
        noun="Holds"
        label={`Pages of ${userName}'s open holds`}
        param="held"
      />
    </Panel>
  );
}
