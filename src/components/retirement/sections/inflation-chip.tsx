import { formatPercent } from "@/lib/utils/format";
import {
  buildPercentPatch,
  decimalToWhole,
} from "@/components/retirement/sections/helpers";
import type {
  Settings,
  UpsertSettingsMutation,
} from "@/components/retirement/sections/types";
import { PROFILE_PANEL_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { ChipEdit, SettingChip } from "@/components/ui/setting-chip";

/** The Inflation chip: shows the rate and saves an edit. A negative rate is valid. */
export function InflationChip({
  settings,
  upsertSettings,
  editable,
}: {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  editable: boolean;
}) {
  return (
    <SettingChip label="Inflation" tip={PROFILE_PANEL_LABELS.tips.inflation}>
      <ChipEdit
        value={decimalToWhole(settings.annualInflation)}
        onSave={(v) => {
          const patch = buildPercentPatch(settings, "annualInflation", v);
          if (patch) upsertSettings.mutate(patch);
        }}
        formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
        type="number"
        isEditable={editable}
      />
    </SettingChip>
  );
}
