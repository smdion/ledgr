"use client";

/** How many automatic versions are kept, and its edit field. */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextAction } from "@/components/ui/text-action";

/** `canEdit`: an admin; a viewer sees the count and can't change it. */
export function RetentionCard({ canEdit }: { canEdit: boolean }) {
  const utils = trpc.useUtils();
  const { data: retentionData } = trpc.version.getRetention.useQuery();
  const setRetentionMutation = trpc.version.setRetention.useMutation({
    onSuccess: () => utils.version.getRetention.invalidate(),
  });
  const [editingRetention, setEditingRetention] = useState(false);
  const [retentionValue, setRetentionValue] = useState(30);
  return (
    <Card title="Retention">
      {editingRetention ? (
        <div className="flex items-center gap-2">
          <input
            aria-label="Retention"
            type="number"
            min={1}
            max={365}
            value={retentionValue}
            onChange={(e) => setRetentionValue(Number(e.target.value))}
            className="border-strong bg-surface-primary text-primary w-20 rounded border px-2 py-1 text-sm"
          />
          <Button
            size="sm"
            onClick={() => {
              setRetentionMutation.mutate({ count: retentionValue });
              setEditingRetention(false);
            }}
          >
            Save
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setEditingRetention(false)}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-primary text-2xl font-semibold tabular-nums">
            {retentionData?.retentionCount ?? 30}
          </span>
          <span className="text-muted text-sm">auto versions kept</span>
          {canEdit && (
            <TextAction
              tone="link"
              onClick={() => {
                setRetentionValue(retentionData?.retentionCount ?? 30);
                setEditingRetention(true);
              }}
              className="ml-auto"
            >
              Edit
            </TextAction>
          )}
        </div>
      )}
      <p className="text-faint mt-2 text-xs">
        Manual versions are never auto-deleted.
      </p>
    </Card>
  );
}
