"use client";

/** The plan's inflation rate on Profiles → Retirement. */
import { HelpTip } from "@/components/ui/help-tip";
import { INFLATION_TIP } from "@/lib/config/display-labels/retirement-help";
import { InlineEdit } from "@/components/ui/inline-edit";
import { decimalToWhole } from "@/components/retirement/sections/helpers";
import type { Settings } from "@/components/retirement/sections/types";
import { formatPercent } from "@/lib/utils/format";

export function InflationField({
  settings,
  onSave,
  isEditable,
}: {
  settings: Settings;
  onSave: (wholePercent: string) => void;
  isEditable: boolean;
}) {
  return (
    <div>
      <span className="text-muted">
        Inflation
        <HelpTip text={INFLATION_TIP} />
      </span>
      <div className="font-medium">
        <InlineEdit
          value={decimalToWhole(settings.annualInflation)}
          onSave={onSave}
          formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
          type="number"
          className="text-sm"
          isEditable={isEditable}
        />
      </div>
    </div>
  );
}
