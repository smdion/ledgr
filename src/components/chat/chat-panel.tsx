"use client";

/**
 * The chat drawer. The conversation lives only in this component's state:
 * each question posts the whole thread to /api/chat, and closing the panel
 * or reloading the page clears it. Nothing is stored on the server.
 */
import { useState } from "react";
import { SlidePanel } from "@/components/ui/slide-panel";
import { Button } from "@/components/ui/button";

type ChatMessage = { role: "user" | "assistant"; content: string };
/** A message as shown: its place in the thread is its key. */
type ShownMessage = ChatMessage & { id: number };

/** What /api/chat answered: the reply, or why there is none. */
type ChatReply = { answer: string } | { error: string };

const NOT_AVAILABLE = "The chat isn't available on this server yet.";
const UNREACHABLE =
  "Ledgr couldn't be reached, or its answer couldn't be read.";

/** Reads the route's JSON as data, never trusting its shape. */
async function readReply(response: Response): Promise<ChatReply> {
  if (response.status === 404) return { error: NOT_AVAILABLE };
  const body: unknown = await response.json();
  const fields = new Map<string, unknown>(
    body !== null && typeof body === "object" ? Object.entries(body) : [],
  );
  const answer = fields.get("answer");
  if (response.ok && typeof answer === "string") return { answer };
  const error = fields.get("error");
  return {
    error: typeof error === "string" ? error : "The chat couldn't answer.",
  };
}

export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: thread.map(({ role, content }) => ({ role, content })),
        }),
      });
      reply = await readReply(response);
    } catch {
      // A network failure or a body that isn't JSON: reply stays UNREACHABLE.
    }
    setPending(false);
    if ("answer" in reply) {
      const answer = reply.answer;
      setMessages([
        ...thread,
        { id: thread.length, role: "assistant", content: answer },
      ]);
      return;
    }
    // An unanswered question leaves the thread, back in the box to retry.
    setMessages(messages);
    setDraft(question);
    setError(reply.error);
  };

  return (
    <SlidePanel isOpen onClose={onClose} title="Ask about your figures">
      <div className="flex h-full flex-col gap-3">
        <div className="flex-1 space-y-3" aria-live="polite">
          {messages.length === 0 && (
            <p className="text-muted text-sm">
              Ask about your retirement projection, net worth, paycheck, budget
              or Coast FIRE. The conversation clears when you close this panel.
            </p>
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
            </div>
          ))}
          {pending && <p className="text-faint text-sm">Working it out…</p>}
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
