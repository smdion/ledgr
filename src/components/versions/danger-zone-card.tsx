"use client";

/** Clears all financial data, once the word "delete" is typed. */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function DangerZoneCard() {
  const utils = trpc.useUtils();
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const resetMutation = trpc.version.resetAllData.useMutation({
    onSuccess: () => {
      utils.invalidate();
      setShowResetConfirm(false);
      setResetConfirmText("");
    },
  });
  return (
    <Card title="Danger Zone">
      {showResetConfirm ? (
        <div className="space-y-3">
          <p className="text-xs text-red-600">
            This will permanently delete all your financial data. Versions and
            app settings will be preserved. This cannot be undone.
          </p>
          <p className="text-muted text-xs">
            Type <span className="font-mono font-bold">delete</span> to confirm:
          </p>
          <input
            type="text"
            value={resetConfirmText}
            onChange={(e) => setResetConfirmText(e.target.value)}
            placeholder="delete"
            className="bg-surface-primary w-full rounded border border-red-300 px-2 py-1.5 text-sm focus:ring-1 focus:ring-red-400 focus:outline-none"
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="xs"
              className="flex-1"
              onClick={() => resetMutation.mutate({ confirmation: "delete" })}
              disabled={
                resetConfirmText !== "delete" || resetMutation.isPending
              }
            >
              {resetMutation.isPending ? "Clearing..." : "Clear All Data"}
            </Button>
            <button
              onClick={() => {
                setShowResetConfirm(false);
                setResetConfirmText("");
              }}
              className="text-secondary bg-surface-elevated hover:bg-surface-strong rounded px-3 py-1.5 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
          </div>
          {resetMutation.error && (
            <p className="text-xs text-red-600">
              {resetMutation.error.message}
            </p>
          )}
        </div>
      ) : (
        <div>
          <button
            onClick={() => setShowResetConfirm(true)}
            className="w-full rounded border border-red-300 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
          >
            Reset App — Clear All Data
          </button>
          <p className="text-faint mt-2 text-xs">
            Removes all financial data. Download a backup first.
          </p>
        </div>
      )}
    </Card>
  );
}
