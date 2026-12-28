"use client";

import { InlineEdit } from "@/components/ui/inline-edit";
import { formatCurrency } from "@/lib/utils/format";

/** A typed asset figure in dollars: click to edit with `canEdit`, read-only without. */
export function AssetFigureEdit({
  value,
  canEdit,
  onSave,
}: {
  value: number;
  canEdit: boolean;
  onSave: (value: number) => void;
}) {
  return (
    <InlineEdit
      isEditable={canEdit}
      value={String(value)}
      onSave={(v) => onSave(Number(v))}
      formatDisplay={(v) => formatCurrency(Number(v))}
      parseInput={(v) => v.replace(/[^0-9.-]/g, "")}
      type="number"
      className="font-medium"
    />
  );
}
