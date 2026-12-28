import type { ReactNode } from "react";

/** The white rounded box that holds a table or a form. */
export function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-panel border border-line bg-surface p-7">
      {children}
    </section>
  );
}

/** A screen's title with one quiet line under it. */
export function PageHeading({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-title">{title}</h1>
      <p className="text-stone">{children}</p>
    </div>
  );
}
