import { InlineEdit } from "@/components/ui/inline-edit";
import { Button } from "@/components/ui/button";
import {
  RAISE_WORDS,
  spendingRaiseText,
} from "@/lib/config/display-labels/retirement-projection";
import { buildSettingsPatch } from "./settings-patch";
import { buildPercentPatch, raiseRateField } from "./helpers";
import { ChipEdit, SettingChip } from "./setting-chip";
import type { Settings, UpsertSettingsMutation } from "./types";

type RaiseProps = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  editable: boolean;
};

/** The raise's field: "Follow inflation" (no raise set) or a raise a year in dollars. */
const raiseEdit = ({ settings, upsertSettings, editable }: RaiseProps) => ({
  value: raiseRateField(settings.spendingRaise),
  onSave: (v: string) => {
    const patch = buildPercentPatch(settings, "spendingRaise", v);
    if (patch) upsertSettings.mutate(patch);
  },
  formatDisplay: (v: string) =>
    spendingRaiseText(v === "" ? null : Number(v) / 100, { asSaved: true }),
  type: "number" as const,
  isEditable: editable,
});

/** Clears a set raise. It shows only while there is one to clear. */
function FollowInflationButton({
  settings,
  upsertSettings,
  editable,
  className,
}: RaiseProps & { className: string }) {
  if (!editable || settings.spendingRaise == null) return null;
  return (
    <Button
      variant="ghost"
      size="xs"
      className={className}
      onClick={() =>
        upsertSettings.mutate(
          buildSettingsPatch(settings, { spendingRaise: null }),
        )
      }
    >
      {RAISE_WORDS.followInflation}
    </Button>
  );
}

/** The Spending raise's control: typing a rate sets it; the button clears it. */
export function RaiseControl({
  className,
  ...raise
}: RaiseProps & { className: string }) {
  return (
    <>
      <InlineEdit {...raiseEdit(raise)} className={className} />
      <FollowInflationButton {...raise} className="ml-1" />
    </>
  );
}

/** The same control as one Profile settings chip. */
export function RaiseChip(raise: RaiseProps) {
  return (
    <SettingChip label={RAISE_WORDS.spending}>
      <ChipEdit {...raiseEdit(raise)} />
      <FollowInflationButton {...raise} className="-my-0.5" />
    </SettingChip>
  );
}
