"use client";

/** How many automatic versions are kept, and its edit field. */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";

/** `canEdit`: setRetention's `version` permission; without it the count is shown, not changed. */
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
          <button
            onClick={() => {
              setRetentionMutation.mutate({ count: retentionValue });
              setEditingRetention(false);
            }}
            className="text-xs text-blue-600 hover:text-blue-700"
          >
            Save
          </button>
          <button
            onClick={() => setEditingRetention(false)}
            className="text-faint hover:text-secondary text-xs"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-primary font-mono text-2xl font-semibold">
            {retentionData?.retentionCount ?? 30}
          </span>
          <span className="text-muted text-sm">auto versions kept</span>
          {canEdit && (
            <button
              onClick={() => {
                setRetentionValue(retentionData?.retentionCount ?? 30);
                setEditingRetention(true);
              }}
              className="ml-auto text-xs text-blue-600 hover:text-blue-700"
            >
              Edit
            </button>
          )}
        </div>
      )}
      <p className="text-faint mt-2 text-xs">
        Manual versions are never auto-deleted.
      </p>
    </Card>
  );
}
