"use client";

/** What one saved version holds: its tables, and the first rows of the table picked. */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";

/** Rendered with the version as its `key`: another version starts with no table picked. */
export function VersionPreview({ versionId }: { versionId: number }) {
  const [previewTable, setPreviewTable] = useState("");
  const { data: previewData } = trpc.version.getPreview.useQuery(
    { versionId, tableName: previewTable },
    { enabled: !!previewTable },
  );
  const { data: versionDetail } = trpc.version.getById.useQuery({
    id: versionId,
  });
  if (!versionDetail) return null;
  return (
    <Card title={`Preview: ${versionDetail.name}`} className="mt-4">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <label className="text-muted text-xs font-medium">Table:</label>
          <select
            aria-label="Table"
            value={previewTable}
            onChange={(e) => setPreviewTable(e.target.value)}
            className="border-strong bg-surface-primary text-primary rounded border px-2 py-1 text-sm"
          >
            <option value="">Select a table...</option>
            {versionDetail.tables.map((t) => (
              <option key={t.tableName} value={t.tableName}>
                {t.tableName} ({t.rowCount} rows)
              </option>
            ))}
          </select>
        </div>

        {/* Per-table row count summary */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4">
          {versionDetail.tables.map((t) => (
            <div
              key={t.tableName}
              className={`cursor-pointer rounded px-2 py-1 text-xs transition-colors ${
                previewTable === t.tableName
                  ? "bg-blue-100 text-blue-800"
                  : "bg-surface-sunken text-muted hover:bg-surface-elevated"
              }`}
              onClick={() => setPreviewTable(t.tableName)}
            >
              <span className="font-medium">{t.tableName}</span>
              <span className="ml-1 tabular-nums">({t.rowCount})</span>
            </div>
          ))}
        </div>

        {/* Preview rows */}
        {previewTable && previewData && (
          <div className="overflow-x-auto">
            <div className="text-faint mb-1 text-xs">
              Showing {Math.min(previewData.rows.length, 50)} of{" "}
              {previewData.rowCount} rows
            </div>
            {previewData.rows.length > 0 ? (
              <table className="w-full border text-xs">
                <thead>
                  <tr className="bg-surface-sunken">
                    {Object.keys(
                      previewData.rows[0] as Record<string, unknown>,
                    ).map((col) => (
                      <th
                        key={col}
                        className="text-muted border-b px-2 py-1 text-left font-medium"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewData.rows.map((row, i) => (
                    <tr
                      key={String((row as Record<string, unknown>).id ?? i)}
                      className="border-subtle hover:bg-surface-sunken border-b"
                    >
                      {Object.entries(row as Record<string, unknown>).map(
                        ([col, val]) => (
                          <td
                            key={col}
                            className="text-secondary max-w-[200px] truncate px-2 py-1 font-mono"
                          >
                            {val === null ? (
                              <span className="text-faint">null</span>
                            ) : typeof val === "object" ? (
                              JSON.stringify(val).slice(0, 80)
                            ) : (
                              String(val)
                            )}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="text-faint py-4 text-center text-xs">
                {"withheld" in previewData && previewData.withheld
                  ? "Not shown — this table holds credentials. A restore still brings it back."
                  : "Table is empty in this version."}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
