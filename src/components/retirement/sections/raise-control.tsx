import { InlineEdit } from "@/components/ui/inline-edit";
import { Button } from "@/components/ui/button";
import {
  RAISE_WORDS,
  spendingRaiseChipTip,
  spendingRaiseText,
} from "@/lib/config/display-labels/retirement-projection";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { buildSettingsPatch } from "./settings-patch";
import { buildPercentPatch, raiseRateField } from "./helpers";
import { ChipEdit, SettingChip } from "@/components/ui/setting-chip";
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

/** Clears a set raise, on spending or pay. It shows only while there is one to clear. */
export function FollowInflationButton({
  raise,
  onClear,
  editable,
  className,
}: {
  raise: string | null;
  onClear: () => void;
  editable: boolean;
  className: string;
}) {
  if (!editable || raise == null) return null;
  return (
    <Button variant="ghost" size="xs" className={className} onClick={onClear}>
      {RAISE_WORDS.followInflation}
    </Button>
  );
}

/** The Spending raise's own use of it. */
const spendingRaiseClear = ({
  settings,
  upsertSettings,
  editable,
}: RaiseProps) => ({
  raise: settings.spendingRaise,
  onClear: () =>
    upsertSettings.mutate(
      buildSettingsPatch(settings, { spendingRaise: null }),
    ),
  editable,
});

/** The Spending raise's control: typing a rate sets it; the button clears it. */
export function RaiseControl({
  className,
  ...raise
}: RaiseProps & { className: string }) {
  return (
    <>
      <InlineEdit {...raiseEdit(raise)} className={className} />
      <FollowInflationButton {...spendingRaiseClear(raise)} className="ml-1" />
    </>
  );
}

/** The same control as one Profile settings chip, with a tip for the strategy that runs. */
export function RaiseChip(raise: RaiseProps) {
  const meta = runningStrategyConfig(raise.settings.withdrawalStrategy);
  const tip = spendingRaiseChipTip(
    meta.label,
    retirementBudgetUse(meta.spendingRule),
  );
  return (
    <SettingChip label={RAISE_WORDS.spending} tip={tip}>
      <ChipEdit {...raiseEdit(raise)} />
      <FollowInflationButton
        {...spendingRaiseClear(raise)}
        className="-my-0.5"
      />
    </SettingChip>
  );
}
