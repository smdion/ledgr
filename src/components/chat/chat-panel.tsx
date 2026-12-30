"use client";

/**
 * The chat drawer. The conversation lives only in this component's state:
 * each question posts the whole thread to /api/chat, and closing the panel
 * or reloading the page clears it. Nothing is stored on the server.
 */
import { useEffect, useRef, useState } from "react";
import { SlidePanel } from "@/components/ui/slide-panel";
import { Button } from "@/components/ui/button";
import type { LookedAt } from "@/lib/config/chat-stream";
import { CHAT_PANEL } from "@/lib/config/display-labels/chat";
import { type ChatReply, readChatReply, UNREACHABLE } from "./read-chat-reply";

type ChatMessage = { role: "user" | "assistant"; content: string };
/** A message as shown: its place in the thread is its key. */
type ShownMessage = ChatMessage & { id: number; lookedAt?: LookedAt[] };

/** Under an answer, folded: the queries and pages it came from, so a person can check it. */
function LookedAtFold({ lookedAt }: { lookedAt: LookedAt[] }) {
  return (
    <details className="text-muted mt-2 text-xs">
      <summary className="cursor-pointer">{CHAT_PANEL.lookedAt}</summary>
      <ol className="mt-1 list-decimal space-y-2 pl-5">
        {lookedAt.map(({ said, detail }, i) => (
          // eslint-disable-next-line react/no-array-index-key -- the same page can be read twice; the list never changes
          <li key={i}>
            {said}
            {detail && (
              <pre className="bg-surface-sunken mt-1 overflow-x-auto rounded p-2 whitespace-pre-wrap">
                {detail}
              </pre>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The answer's text so far, while it is being written. */
  const [writing, setWriting] = useState("");
  const asking = useRef<AbortController | null>(null);
  // Closing the drawer stops the question in flight.
  useEffect(() => () => asking.current?.abort(), []);

  const ask = async () => {
    const question = draft.trim();
    if (!question || pending) return;
    const asked: ShownMessage = {
      id: messages.length,
      role: "user",
      content: question,
    };
    const thread = [...messages, asked];
    setMessages(thread);
    setDraft("");
    setError(null);
    setPending(true);
    let reply: ChatReply = { error: UNREACHABLE };
    asking.current = new AbortController();
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: thread.map(({ role, content }) => ({ role, content })),
        }),
        signal: asking.current.signal,
      });
      reply = await readChatReply(response, setWriting);
    } catch {
      // A network failure or a body that isn't JSON: reply stays UNREACHABLE.
    }
    setPending(false);
    setWriting("");
    if ("answer" in reply) {
      const { answer, lookedAt } = reply;
      setMessages([
        ...thread,
        { id: thread.length, role: "assistant", content: answer, lookedAt },
      ]);
      return;
    }
    // An unanswered question leaves the thread, back in the box to retry.
    setMessages(messages);
    setDraft(question);
    setError(reply.error);
  };

  return (
    <SlidePanel isOpen onClose={onClose} title={CHAT_PANEL.title}>
      <div className="flex h-full flex-col gap-3">
        <div className="flex-1 space-y-3" aria-live="polite">
          {messages.length === 0 && (
            <div className="text-muted space-y-2 text-sm">
              <ul className="list-disc space-y-1 pl-5">
                {CHAT_PANEL.intro.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p>{CHAT_PANEL.clears}</p>
            </div>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
                m.role === "user"
                  ? "bg-surface-sunken text-primary ml-8"
                  : "text-secondary mr-8"
              }`}
            >
              {m.content}
              {m.lookedAt && <LookedAtFold lookedAt={m.lookedAt} />}
            </div>
          ))}
          {writing && (
            // Not announced piece by piece: the finished answer is.
            <div
              className="text-secondary mr-8 rounded-lg px-3 py-2 text-sm whitespace-pre-wrap"
              aria-live="off"
            >
              {writing}
            </div>
          )}
          {pending && !writing && (
            <p className="text-faint text-sm">Working it out…</p>
          )}
          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <textarea
            aria-label="Question"
            value={draft}
            rows={2}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask();
              }
            }}
            className="border-default bg-surface-primary text-primary flex-1 resize-none rounded-md border px-3 py-2 text-sm"
          />
          <Button type="submit" size="sm" disabled={pending || !draft.trim()}>
            Send
          </Button>
        </form>
      </div>
    </SlidePanel>
  );
}
