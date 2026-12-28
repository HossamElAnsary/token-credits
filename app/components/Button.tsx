import type { ButtonHTMLAttributes } from "react";

import { Arrow } from "./Arrow";

type Props = ButtonHTMLAttributes<HTMLButtonElement>;

const PILL =
  "inline-flex h-12 cursor-pointer items-center justify-center rounded-full text-control font-medium disabled:cursor-default disabled:opacity-55";

/** The one button on a screen that does the main thing: ink, with the amber arrow. */
export function MainButton({ children, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`${PILL} gap-3.5 bg-ink pr-1.5 pl-5.5 text-surface`}
    >
      {children}
      <span className="inline-flex size-9 items-center justify-center rounded-full bg-amber text-ink">
        <Arrow to="right" />
      </span>
    </button>
  );
}

/** Every other button: an outline. */
export function QuietButton({ children, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`${PILL} border border-line bg-transparent px-5.5 text-ink`}
    >
      {children}
    </button>
  );
}
