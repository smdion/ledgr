import { formatPercent } from "@/lib/utils/format";
import {
  buildPercentPatch,
  storedInflationPercent,
} from "@/components/retirement/sections/helpers";
import type {
  Settings,
  UpsertSettingsMutation,
} from "@/components/retirement/sections/types";
import { PROFILE_PANEL_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { ChipEdit, SettingChip } from "@/components/ui/setting-chip";
import { STATUS_COLORS } from "@/lib/utils/colors";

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
        value={storedInflationPercent(settings)}
        onSave={(v) => {
          const patch = buildPercentPatch(settings, "annualInflation", v);
          if (patch) upsertSettings.mutate(patch);
        }}
        formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
        type="number"
        isEditable={editable}
      />
      <InflationHeldNote settings={settings} />
    </SettingChip>
  );
}

/** The note when the stored rate is outside the engine's limits, so the plan runs the limit. */
export function InflationHeldNote({ settings }: { settings: Settings }) {
  if (!settings.inflationHeld) return null;
  return (
    <span
      className={`text-caption block basis-full ${STATUS_COLORS.amber.text}`}
    >
      {settings.inflationHeld.notes.join(" ")}
    </span>
  );
}
