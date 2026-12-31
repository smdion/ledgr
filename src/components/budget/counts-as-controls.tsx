"use client";

/** The Budget page's "Counts as" controls: the picker, a line's chip and the row the chip opens. */
import { Button } from "@/components/ui/button";
import { DisclosureButton } from "@/components/ui/disclosure-button";
import { LabelOptions } from "@/components/ui/label-options";
import { BUDGET_SERVICES, isBudgetApiService } from "@/lib/config/budget-apps";
import { COUNTS_AS_LABELS } from "@/lib/config/counts-as";
import { COUNTS_AS_VALUES, type CountsAs } from "@/lib/config/enum-values";
import type { RawItem } from "./types";

/** What one budget line is set to count as. */
export type CountsAsChoice = { id: number; countsAs: CountsAs };

export function CountsAsSelect({
  label,
  placeholder,
  value,
  onChoose,
}: {
  /** The select's accessible name. */
  label: string;
  /** What it reads until something is chosen. */
  placeholder: string;
  value: CountsAs | null;
  onChoose: (countsAs: CountsAs) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => {
        const chosen = COUNTS_AS_VALUES.find((v) => v === e.target.value);
        if (chosen) onChoose(chosen);
      }}
      className="bg-surface-primary text-secondary border-default max-w-full rounded border px-1.5 py-1 text-xs max-md:w-28"
    >
      {value === null && <option value="">{placeholder}</option>}
      <LabelOptions labels={COUNTS_AS_LABELS} />
    </select>
  );
}

/** What a line counts as: a chip that opens its choice, or plain text for a viewer. */
export function CountsAsCell({
  item,
  canEdit,
  isOpen,
  onToggle,
}: {
  item: RawItem;
  canEdit: boolean;
  isOpen: boolean;
  onToggle: () => void;
}) {
  // Its money is the contribution's, which the Dashboard counts in its own row.
  if (item.contributionAccountId != null)
    return <span className="text-faint text-xs">Contribution</span>;
  const label = item.countsAs ? COUNTS_AS_LABELS[item.countsAs] : "Not sorted";
  if (!canEdit) return <span className="text-muted text-xs">{label}</span>;
  return (
    <DisclosureButton
      open={isOpen}
      onToggle={onToggle}
      chevron="none"
      className={`text-caption rounded-full px-2 py-0.5 font-medium whitespace-nowrap max-md:py-1.5 ${
        item.countsAs
          ? "bg-surface-strong text-secondary hover:text-primary"
          : "bg-amber-100 text-amber-800"
      }`}
    >
      <span className="sr-only">{item.subcategory} counts as: </span>
      {label}
    </DisclosureButton>
  );
}

/** The row under a line: its budget-app category, when it has one, and what the line counts as. */
export function CountsAsChoiceRow({
  item,
  apiService,
  colSpan,
  onChoose,
  onDone,
}: {
  item: RawItem;
  /** The connected budget app; null with none. */
  apiService: string | null;
  colSpan: number;
  onChoose: (countsAs: CountsAs) => void;
  onDone: () => void;
}) {
  return (
    <tr className="bg-surface-sunken border-subtle border-b">
      <td colSpan={colSpan} className="px-4 py-2">
        <div className="sticky left-4 inline-flex max-w-[calc(100vw-4rem)] flex-wrap items-end gap-4">
          {isBudgetApiService(apiService) && item.apiCategoryId && (
            <div className="text-xs">
              <div className="text-muted">
                Linked to {BUDGET_SERVICES[apiService].label}
              </div>
              <div className="text-primary font-medium">
                {item.apiCategoryName}
              </div>
            </div>
          )}
          <div className="text-xs">
            <div className="text-muted">Counts as</div>
            <CountsAsSelect
              label={`What ${item.subcategory} counts as`}
              placeholder="Choose…"
              value={item.countsAs}
              onChoose={onChoose}
            />
          </div>
          <Button variant="secondary" size="xs" onClick={onDone}>
            Done
          </Button>
        </div>
      </td>
    </tr>
  );
}
