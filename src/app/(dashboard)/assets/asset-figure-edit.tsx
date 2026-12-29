"use client";

import { InlineEdit } from "@/components/ui/inline-edit";
import { currencyOrDash } from "@/lib/utils/format";

/** A typed asset figure in dollars, a dash until one is typed (null): click to edit with
 *  `canEdit`, read-only without. */
export function AssetFigureEdit({
  value,
  canEdit,
  onSave,
}: {
  value: number | null;
  canEdit: boolean;
  onSave: (value: number) => void;
}) {
  return (
    <InlineEdit
      isEditable={canEdit}
      value={value === null ? "" : String(value)}
      onSave={(v) => onSave(Number(v))}
      formatDisplay={(v) => currencyOrDash(v === "" ? null : Number(v))}
      parseInput={(v) => v.replace(/[^0-9.-]/g, "")}
      type="number"
      className="font-medium"
    />
  );
}
