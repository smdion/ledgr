"use client";

/** The FI target group: the viewed Retirement Profile's "FI target spending".
 *  No strategy reads it, so it sits outside the strategy box. */
import { useId } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import {
  FI_SPENDING_VALUES,
  type FiSpendingMode,
} from "@/lib/config/fi-spending";
import {
  FI_SPENDING_HELP,
  FI_SPENDING_LABELS,
  FI_SPENDING_TITLE,
} from "@/lib/config/display-labels";

export function FiTargetSection({
  value,
  onChange,
  isEditable,
}: {
  /** Undefined until the profile's row loads: nothing to show yet. */
  value: FiSpendingMode | undefined;
  onChange: (value: FiSpendingMode) => void;
  isEditable: boolean;
}) {
  const id = useId();
  if (value === undefined) return null;
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          FI target
        </h4>
        <div className="flex-1 border-t" />
      </div>
      <div className="text-sm">
        <label htmlFor={id} className="text-muted">
          {FI_SPENDING_TITLE}
          <HelpTip text={FI_SPENDING_HELP} />
        </label>
        <div className="font-medium">
          <select
            id={id}
            value={value}
            onChange={(e) => {
              const picked = FI_SPENDING_VALUES.find(
                (v) => v === e.target.value,
              );
              if (picked) onChange(picked);
            }}
            disabled={!isEditable}
            className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {FI_SPENDING_VALUES.map((v) => (
              <option key={v} value={v}>
                {FI_SPENDING_LABELS[v]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
