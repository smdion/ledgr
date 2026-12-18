/** The viewed Retirement Profile's FI rate, with help that says what its FI target covers. */
"use client";

import type { FiSpendingMode } from "@/lib/config/fi-spending";
import { fiRateHelp } from "@/lib/config/display-labels";
import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";
import { formatPercent } from "@/lib/utils/format";
import { decimalToWhole, wholeToDecimal } from "./helpers";

type Props = {
  /** The rate as the FI target reads it; null until the profile loads. */
  fiRate: { rate: number; isDefault: boolean } | null;
  /** The profile's FI target spending; undefined until it loads, as `fiRate` is null. */
  fiSpending: FiSpendingMode | undefined;
  setFiRate: (decimal: string) => void;
  isEditable: boolean;
};

export function FiRateSection({
  fiRate,
  fiSpending,
  setFiRate,
  isEditable,
}: Props) {
  if (!fiRate || !fiSpending) return null;
  return (
    <div>
      <span className="text-muted">
        FI rate
        <HelpTip text={fiRateHelp(fiSpending)} />
      </span>
      <div className="font-medium">
        <InlineEdit
          value={decimalToWhole(String(fiRate.rate))}
          onSave={(v) => {
            const decimal = wholeToDecimal(v);
            // The router's bound: above 0, at most 1.
            if (decimal !== null && Number(decimal) > 0 && Number(decimal) <= 1)
              setFiRate(decimal);
          }}
          formatDisplay={(v) =>
            `${formatPercent(Number(v) / 100, 2)}${fiRate.isDefault ? " (default)" : ""}`
          }
          parseInput={(v) => v.replace(/[^0-9.]/g, "")}
          type="number"
          className="text-sm"
          isEditable={isEditable}
          ariaLabel="FI rate"
        />
      </div>
    </div>
  );
}
