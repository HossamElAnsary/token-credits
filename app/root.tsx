import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";
import { useLiveUpdates } from "./lib/live-updates";

export const meta: Route.MetaFunction = () => [{ title: "Token credits" }];

// The two typefaces of the design: Inter for words, Intel One Mono for numbers.
export const links: Route.LinksFunction = () => [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..700&display=swap",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Intel+One+Mono:wght@400;500&display=swap",
  },
];

const TAB =
  "text-control inline-flex h-11 items-center justify-center rounded-full border px-5.5 font-medium no-underline";
const TAB_LIT = "border-ink bg-ink text-surface hover:text-surface";
const TAB_IDLE = "border-line bg-surface text-ink";

// A tab is lit on its own page and on every page under it: "Users" stays lit
// on one user's page (/users/3).
function Tab({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `${TAB} ${isActive ? TAB_LIT : TAB_IDLE}`}
    >
      {children}
    </NavLink>
  );
}

// The frame around every screen, the error page included, so there is always
// a way back to the tables.
export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <div className="mx-auto flex min-h-screen max-w-[1120px] flex-col gap-7 p-6">
          <header className="flex flex-wrap items-center justify-between gap-3 rounded-bar border border-line bg-surface p-2.5">
            <nav
              aria-label="Main"
              className="flex flex-wrap items-center gap-2"
            >
              <span className="px-4 text-brand font-semibold tracking-[-0.4px]">
                Token credits
              </span>
              <Tab to="/users">Users</Tab>
              <Tab to="/transactions">Transactions</Tab>
            </nav>
            <span className="px-4 py-2 text-hint text-stone">
              Admin console · no login
            </span>
          </header>
          <main className="flex flex-col gap-7">{children}</main>
        </div>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  // Every screen reads its data again when the server says something changed.
  useLiveUpdates();
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  // An address with no page behind it, or a loader that threw a 404.
  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-title">No such page</h1>
        <p>
          <Link to="/users">All users</Link>
        </p>
      </div>
    );
  }

  // Anything else is a fault of ours. The detail is shown only while
  // developing: a visitor has no use for it and it can give away how the
  // server is built.
  const detail =
    import.meta.env.DEV && error instanceof Error
      ? (error.stack ?? error.message)
      : null;
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-title">Something went wrong</h1>
      {detail && (
        <pre className="overflow-x-auto rounded-box border border-line bg-surface p-4 text-xs">
          {detail}
        </pre>
      )}
    </div>
  );
}
