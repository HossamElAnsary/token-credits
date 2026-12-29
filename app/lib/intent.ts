// What the admin decided to do, and the form fields that carry it to the server.

import type { CloseAsk } from "~/components/CloseHoldDialog";
import type { Ask } from "~/components/TokenForm";

/** One thing the admin decided to do. The key names it, however often it is sent. */
export type Intent = (Ask | CloseAsk) & { key: string };

/** The form's fields for an intent; `charge` is what a settle takes from its hold. */
export function fieldsOf(
  intent: Intent,
  charge?: number,
): Record<string, string> {
  const { key } = intent;
  if (intent.kind === "settle" || intent.kind === "release") {
    return {
      kind: intent.kind,
      hold: String(intent.hold.id),
      amount: String(charge ?? ""),
      key,
    };
  }
  return {
    kind: intent.kind,
    amount: String(intent.amount),
    note: intent.note ?? "",
    key,
  };
}
