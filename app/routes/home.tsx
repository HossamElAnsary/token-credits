import { redirect } from "react-router";

// "/" has no screen of its own: the app starts at the list of users.
export function loader() {
  return redirect("/users");
}
