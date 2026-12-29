"use client";

import { useState, type ReactNode } from "react";
import { FormInput } from "@/components/forms";
import { BUILT_IN_MIX_TEXT } from "@/lib/config/display-labels/growth";
import { formatPercent } from "@/lib/utils/format";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import { EditBar, GoBackToSource, profileCount } from "./edit-controls";
import {
  mixDraft,
  mixDraftRows,
  type MixDraft,
  type MixSaveRows,
} from "./growth-draft";

export type GlidePathMixEditorProps = {
  title: string;
  assetClasses: ProfileGrowthModel["assetClasses"];
  rows: ProfileGrowthModel["rows"];
  /** Whether Edit is offered; false shows the mix read-only. */
  editable: boolean;
  /** Profiles that read this mix, for a system glide path. */
  usedBy?: number;
  /** What the mix is based on, under the title. */
  about?: ReactNode;
  /** What a save changes, shown while editing. */
  editNote?: string;
  /** The way back from the household's own version of a system glide path: the published mix's
   *  name ("Vanguard's mix") and the action; absent when there is nothing to go back from. */
  goBack?: { to: string; onGoBack: () => void };
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSave: (rows: MixSaveRows) => void | Promise<unknown>;
  /** Given, the editor opens ready to type, and Cancel calls it. */
  onLeave?: () => void;
  pending: boolean;
};

/** A stored share as whole-percent text, "–" when the row has none for the class. */
function shareText(
  row: ProfileGrowthModel["rows"][number] | undefined,
  assetClassId: number,
): string {
  const share = row?.allocations.find((a) => a.assetClassId === assetClassId);
  return share ? formatPercent(share.share, 0) : "–";
}

/** One glide path's mix by age: a read-only table, or an editor whose Save sends every row
 *  at 100%. Used for the system paths in Settings and a profile's Custom on Retirement. */
export function GlidePathMixEditor({
  title,
  assetClasses,
  rows,
  editable,
  usedBy,
  about,
  editNote,
  goBack,
  onSave,
  onLeave,
  pending,
}: GlidePathMixEditorProps) {
  const [draft, setDraft] = useState<MixDraft | null>(() =>
    onLeave ? mixDraft(rows, assetClasses) : null,
  );
  const [problem, setProblem] = useState<string | null>(null);
  // A lock taken mid-edit hides the editor; the typing waits for the unlock.
  const editing = editable ? draft : null;
  const columns = assetClasses.filter(
    (ac) =>
      ac.isActive ||
      rows.some((r) => r.allocations.some((a) => a.assetClassId === ac.id)),
  );

  const save = () => {
    const result = draft && mixDraftRows(draft, assetClasses);
    if (!result) return;
    if ("problem" in result) return setProblem(result.problem);
    setProblem(null);
    void Promise.resolve(onSave(result.rows)).then(
      () => setDraft(null),
      () => undefined,
    );
  };
  const setCell = (rowIndex: number, id: number, value: string) =>
    setDraft(
      (prev) =>
        prev?.map((d, i) =>
          i === rowIndex
            ? { age: d.age, cells: { ...d.cells, [id]: value } }
            : d,
        ) ?? null,
    );

  return (
    <section aria-label={title}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <div className="flex items-center gap-2">
          {usedBy !== undefined && (
            <span className="text-caption text-muted">
              Used by {profileCount(usedBy)}
            </span>
          )}
          <EditBar
            name={title}
            editing={editing !== null}
            editable={editable}
            pending={pending}
            onEdit={() => setDraft(mixDraft(rows, assetClasses))}
            onCancel={() => {
              setDraft(null);
              setProblem(null);
              onLeave?.();
            }}
            onSave={save}
          />
        </div>
      </div>
      {about}
      {editing && editNote && (
        <p className="text-caption text-amber-700">{editNote}</p>
      )}
      <div className="overflow-x-auto">
        <table className="text-label w-full border-collapse">
          <thead>
            <tr className="border-b">
              <th className="text-muted py-1 pr-2 text-left font-medium">
                Age
              </th>
              {columns.map((ac) => (
                <th
                  key={ac.id}
                  className="text-muted px-1.5 py-1 text-right font-medium"
                >
                  {ac.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.age} className="border-subtle border-b">
                <td className="text-muted py-0.5 pr-2 font-medium">
                  {row.age}
                </td>
                {columns.map((ac) => (
                  <td key={ac.id} className="px-0.5 py-0.5 text-right">
                    {editing ? (
                      <FormInput
                        type="number"
                        step="1"
                        aria-label={`${title}, age ${row.age}, ${ac.name} (%)`}
                        value={editing[rowIndex]?.cells[ac.id] ?? ""}
                        onChange={(e) =>
                          setCell(rowIndex, ac.id, e.target.value)
                        }
                        className="text-center tabular-nums"
                      />
                    ) : (
                      <span className="tabular-nums">
                        {shareText(row, ac.id)}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {problem}
        </p>
      )}
      {goBack && usedBy !== undefined && editable && !draft && (
        <div className="mt-1">
          <GoBackToSource
            what={title}
            label={BUILT_IN_MIX_TEXT.goBackTo(goBack.to)}
            to={goBack.to}
            usedBy={usedBy}
            disabled={pending}
            pending={pending}
            onReset={goBack.onGoBack}
          />
        </div>
      )}
    </section>
  );
}
