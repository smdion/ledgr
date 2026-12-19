import { formatPercent } from "@/lib/utils/format";
import {
  buildPercentPatch,
  decimalToWhole,
} from "@/components/retirement/sections/helpers";
import type {
  Settings,
  UpsertSettingsMutation,
} from "@/components/retirement/sections/types";
import { ChipEdit, SettingChip } from "./setting-chip";

/** One percent chip (inflation, withdrawal rate): shows the setting and saves an edit. */
export function PercentChip({
  label,
  field,
  settings,
  upsertSettings,
  editable,
  min,
}: {
  label: string;
  /** A percent setting stored as a decimal fraction (e.g. "0.035"). */
  field: "annualInflation" | "withdrawalRate";
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  editable: boolean;
  /** The least percent the field takes; none when a negative rate is valid. */
  min?: number;
}) {
  return (
    <SettingChip label={label}>
      <ChipEdit
        value={decimalToWhole(settings[field])}
        onSave={(v) => {
          const patch = buildPercentPatch(settings, field, v);
          if (patch) upsertSettings.mutate(patch);
        }}
        formatDisplay={(v) => formatPercent(Number(v) / 100, 2)}
        type="number"
        min={min}
        isEditable={editable}
      />
    </SettingChip>
  );
}
