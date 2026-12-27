import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { TextAction } from "@/components/ui/text-action";

/** The warn box for balance edits not pushed to the budget app yet: its
 *  sentence and, where given, the Sync button and Dismiss. With no
 *  `onSync` (no permission to push), the box only says what is pending. */
export function SyncPendingCallout({
  isPending,
  onDismiss,
  onSync,
  service,
  children,
}: {
  isPending: boolean;
  onDismiss?: () => void;
  onSync?: () => void;
  service: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="warn">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span>{children}</span>
        <span className="flex shrink-0 items-center gap-2">
          {onSync && (
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={(e) => {
                e.stopPropagation();
                onSync();
              }}
            >
              {isPending ? "Syncing…" : `Sync to ${service}`}
            </Button>
          )}
          {onDismiss && (
            <TextAction tone="muted" onClick={onDismiss}>
              Dismiss
            </TextAction>
          )}
        </span>
      </div>
    </Callout>
  );
}
