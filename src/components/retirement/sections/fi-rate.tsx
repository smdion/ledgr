/** The viewed Retirement Profile's FI rate: the FI target is the Budget's yearly spending over the
 *  active Retirement Profile's FI rate. */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";
import { formatPercent } from "@/lib/utils/format";
import { decimalToWhole, wholeToDecimal } from "./helpers";

type Props = {
  /** The rate as the FI target reads it; null until the profile loads. */
  fiRate: { rate: number; isDefault: boolean } | null;
  setFiRate: (decimal: string) => void;
  isEditable: boolean;
};

export function FiRateSection({ fiRate, setFiRate, isEditable }: Props) {
  if (!fiRate) return null;
  return (
    <div>
      <span className="text-muted">
        FI rate
        <HelpTip text="The FI target on the Net Worth page is your Budget's yearly spending ÷ the active Retirement Profile's FI rate. No withdrawal strategy reads it." />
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
