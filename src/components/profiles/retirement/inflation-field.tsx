"use client";

/** The plan's inflation rate on Profiles → Retirement: the stored rate, with the note when the
 *  plan is held to another. */
import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";
import { storedInflationPercent } from "@/components/retirement/sections/helpers";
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
        <HelpTip text="How much prices rise each year in the projection. It raises your expenses and converts amounts to today's dollars. The Simulation varies inflation around this rate from year to year." />
      </span>
      <div className="font-medium">
        <InlineEdit
          value={storedInflationPercent(settings)}
          onSave={onSave}
          formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
          type="number"
          className="text-sm"
          isEditable={isEditable}
        />
      </div>
      {settings.inflationHeld && (
        <p className="text-caption text-amber-600">
          {settings.inflationHeld.notes}
        </p>
      )}
    </div>
  );
}
