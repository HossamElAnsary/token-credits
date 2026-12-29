import type { Ref } from "react";

import { type Answer, isNoAnswer, messageFor } from "~/lib/answer";

import { Message } from "./Message";

type Props = {
  /** Lets the page scroll the message into view when an answer arrives. */
  ref: Ref<HTMLDivElement>;
  answer: Answer;
  userName: string;
  /** Sends the same request again, with the same key. */
  onRetry: () => void;
  /** True while a request is on its way. */
  sending: boolean;
};

/** The answer to the page's last request. After "No answer" it carries "Try again". */
export function AnswerMessage(props: Props) {
  const { ref, answer, userName, onRetry, sending } = props;
  const message = messageFor(answer, userName);

  return (
    <Message
      ref={ref}
      tone={message.tone}
      tag={message.tag}
      action={
        isNoAnswer(answer) && (
          <button
            type="button"
            disabled={sending}
            onClick={onRetry}
            className="h-11 cursor-pointer rounded-full bg-amber px-4.5 text-sm font-semibold text-ink disabled:cursor-default disabled:opacity-55"
          >
            {sending ? "Sending…" : "Try again"}
          </button>
        )
      }
    >
      {message.text}
    </Message>
  );
}
