import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("users", "routes/users.tsx"),
  route("users/:userId", "routes/user.tsx"),
  route("transactions", "routes/transactions.tsx"),
  route("check", "routes/check.ts"),
  route("changes", "routes/changes.ts"),
] satisfies RouteConfig;
