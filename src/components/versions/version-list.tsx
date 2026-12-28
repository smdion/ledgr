"use client";

/** Every saved version, newest first, with its size and its Preview, Restore and Delete. */

import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import {
  TABLE_FIXED_CARD,
  TABLE_FIXED_NAME,
} from "@/components/ui/table-frame";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { formatDate } from "@/lib/utils/format";

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes === 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type VersionListProps = {
  /** The `version` permission: Preview, Restore and Delete are versionProcedures. */
  canManage: boolean;
  /** The version whose preview is open. */
  previewVersionId: number | null;
  setPreviewVersionId: (id: number | null) => void;
  setRestoreTarget: (target: { id: number; name: string }) => void;
  setDeleteTarget: (id: number) => void;
};

export function VersionList({
  canManage,
  previewVersionId,
  setPreviewVersionId,
  setRestoreTarget,
  setDeleteTarget,
}: VersionListProps) {
  const versionsQuery = trpc.version.list.useQuery();
  const { data: versions } = versionsQuery;
  return (
    <Card title="All Versions">
      {queryPending(versionsQuery) ? (
        <QueryBoundary
          query={versionsQuery}
          what="the versions"
          fallback={
            <div className="text-muted animate-pulse py-8 text-center text-sm">
              Loading versions...
            </div>
          }
        />
      ) : !versions || versions.length === 0 ? (
        <EmptyState
          message="No versions yet"
          hint={
            canManage
              ? "Create a manual version or wait for the next automatic version."
              : "The next automatic version will appear here."
          }
        />
      ) : (
        <ScrollEdges className="-mx-3 sm:-mx-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th
                  className={`text-muted px-3 py-2 font-medium ${TABLE_FIXED_CARD}`}
                >
                  Name
                </th>
                <th className="text-muted px-3 py-2 font-medium">Type</th>
                <th className="text-muted px-3 py-2 text-right font-medium">
                  Tables
                </th>
                <th className="text-muted px-3 py-2 text-right font-medium">
                  Rows
                </th>
                <th className="text-muted px-3 py-2 text-right font-medium">
                  Size
                </th>
                <th className="text-muted px-3 py-2 font-medium">Created</th>
                <th className="text-muted px-3 py-2 font-medium">By</th>
                {canManage && (
                  <th className="text-muted px-3 py-2 text-right font-medium">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr
                  key={v.id}
                  className="border-subtle hover:bg-surface-sunken border-b"
                >
                  <td className={`text-primary px-3 py-2 ${TABLE_FIXED_CARD}`}>
                    <div className={`font-medium ${TABLE_FIXED_NAME}`}>
                      {v.name}
                    </div>
                    {v.description && (
                      <div className="text-faint mt-0.5 max-w-[200px] truncate text-xs">
                        {v.description}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`text-caption inline-block rounded px-1.5 py-0.5 font-medium ${
                        v.versionType === "auto"
                          ? "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300"
                          : "bg-purple-100 text-purple-700"
                      }`}
                    >
                      {v.versionType}
                    </span>
                  </td>
                  <td className="text-muted px-3 py-2 text-right font-mono">
                    {v.tableCount}
                  </td>
                  <td className="text-muted px-3 py-2 text-right font-mono">
                    {v.totalRows.toLocaleString()}
                  </td>
                  <td className="text-muted px-3 py-2 text-right font-mono">
                    {formatBytes(v.sizeEstimateBytes)}
                  </td>
                  <td className="text-muted px-3 py-2 whitespace-nowrap">
                    {formatDate(new Date(v.createdAt), "dateTime")}
                  </td>
                  <td className="text-muted px-3 py-2">{v.createdBy}</td>
                  {canManage && (
                    <td className="px-3 py-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() =>
                            setPreviewVersionId(
                              previewVersionId === v.id ? null : v.id,
                            )
                          }
                          className="rounded px-1.5 py-0.5 text-xs text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                        >
                          {previewVersionId === v.id ? "Close" : "Preview"}
                        </button>
                        <button
                          onClick={() =>
                            setRestoreTarget({ id: v.id, name: v.name })
                          }
                          className="rounded px-1.5 py-0.5 text-xs text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                        >
                          Restore
                        </button>
                        <Button
                          variant="danger-ghost"
                          size="xs"
                          onClick={() => setDeleteTarget(v.id)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollEdges>
      )}
    </Card>
  );
}
