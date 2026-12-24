"use client";

/** After an upgrade: where the backup taken before it was saved, until dismissed. */

import { trpc } from "@/lib/trpc";
import { hasPermission, useUser } from "@/lib/context/user-context";

export function UpgradeBanner() {
  // dismissUpgradeBanner is a versionProcedure.
  const canDismiss = hasPermission(useUser(), "version");
  const utils = trpc.useUtils();
  const { data: upgradeBanner } = trpc.version.getUpgradeBanner.useQuery();
  const dismissBannerMutation = trpc.version.dismissUpgradeBanner.useMutation({
    onSuccess: () => utils.version.getUpgradeBanner.invalidate(),
  });
  if (!upgradeBanner) return null;
  return (
    <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-200">
            Upgrade complete
          </h3>
          <p className="mt-1 text-sm text-blue-800 dark:text-blue-300">
            Your data was updated automatically. A backup from before the
            upgrade was saved to{" "}
            <code className="rounded bg-blue-100 px-1 py-0.5 font-mono text-xs dark:bg-blue-900/50">
              {upgradeBanner.backupPath}
            </code>
            .
          </p>
          <p className="mt-1.5 text-xs text-blue-700 dark:text-blue-400">
            {upgradeBanner.backupPath.endsWith(".db")
              ? "To go back, stop Ledgr, put this file in place of your database file, and start the previous version."
              : canDismiss
                ? "To go back to it, use Import Backup above. Older backups can still be imported — they're converted to the current version automatically."
                : "To go back to it, ask someone who can import backups."}
          </p>
          {upgradeBanner.backupPath.startsWith("/tmp/") && (
            <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
              This copy is inside the container and is lost when the container
              is recreated — copy it somewhere safe, and set LEDGR_BACKUP_DIR to
              a mounted folder.
            </p>
          )}
        </div>
        {canDismiss && (
          <button
            onClick={() => dismissBannerMutation.mutate()}
            disabled={dismissBannerMutation.isPending}
            className="shrink-0 rounded px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/50"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}
