/** The budget summary's open/close toggle for an expanding row. */
import { ExpandRowButton } from "@/components/ui/expand-row-button";
import { BUDGET_SUMMARY_ROW_NAMES as ROW_NAMES } from "@/lib/config/display-labels/budget-help";

export function RowToggle(p: {
  open: boolean;
  row: keyof typeof ROW_NAMES;
  onToggle?: () => void;
}) {
  return (
    <ExpandRowButton
      expanded={p.open}
      label={ROW_NAMES[p.row]}
      onToggle={p.onToggle}
    />
  );
}
