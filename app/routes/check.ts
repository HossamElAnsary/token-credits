import { db } from "~/db.server";
import { checkBalances } from "~/tokens/reconcile";

// No screen of its own: the Transactions screen asks this address for the
// result when "Run the check" is pressed. It reads; it changes nothing.
export function loader() {
  return checkBalances(db);
}
