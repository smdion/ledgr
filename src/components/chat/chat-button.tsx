"use client";

/** The top bar's chat button: shown only while the chat is available (a key
 *  saved, chat on, no demo). The panel's code loads on the first open. */
import { lazy, Suspense, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

const ChatPanel = lazy(() => import("./chat-panel"));

export function ChatButton() {
  const { data: status } = trpc.chat.getStatus.useQuery();
  const [open, setOpen] = useState(false);
  if (!status?.available) return null;
  return (
    <div className="bg-surface-primary border-default flex items-center border-b px-2 print:hidden">
      <Button
        variant="ghost"
        size="xs"
        aria-haspopup="dialog"
        aria-label="Ask Ledgr"
        title="Ask about your figures"
        onClick={() => setOpen(true)}
      >
        Ask
      </Button>
      {open && (
        <Suspense fallback={null}>
          <ChatPanel onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
