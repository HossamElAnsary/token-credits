import type { ReactNode, Ref } from "react";

export type Tone = "done" | "refused" | "no_answer" | "busy";

// Each tone has a word (the tag) as well as a colour, so the colour is never
// the only thing that tells them apart.
const COLOURS: Record<Tone, { box: string; tag: string }> = {
  done: { box: "bg-done-soft text-done", tag: "border-done" },
  refused: { box: "bg-refused-soft text-refused", tag: "border-refused" },
  no_answer: { box: "bg-waiting-soft text-waiting", tag: "border-waiting" },
  busy: { box: "bg-busy-soft text-busy", tag: "border-busy" },
};

type Props = {
  tone: Tone;
  /** The word in the small pill: "Done", "Refused", "No answer", "Busy". */
  tag: string;
  children: ReactNode;
  /** A button at the end of the message, such as "Try again". */
  action?: ReactNode;
  /** Lets the page scroll the message into view when an answer arrives. */
  ref?: Ref<HTMLDivElement>;
};

/** What happened to a request, said in one line. Screen readers announce it. */
export function Message({ tone, tag, children, action, ref }: Props) {
  const colours = COLOURS[tone];
  return (
    <div
      ref={ref}
      role="status"
      className={`flex flex-wrap items-center gap-3.5 rounded-box px-5 py-4 text-sm ${colours.box}`}
    >
      <span
        className={`flex-none rounded-full border px-2.5 py-1 text-xs font-semibold ${colours.tag}`}
      >
        {tag}
      </span>
      <span className="min-w-[200px] flex-1">{children}</span>
      {action}
    </div>
  );
}
