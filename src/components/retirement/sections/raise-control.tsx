import { InlineEdit } from "@/components/ui/inline-edit";
import { Button } from "@/components/ui/button";
import {
  RAISE_WORDS,
  spendingRaiseText,
} from "@/lib/config/display-labels/retirement-projection";
import { buildSettingsPatch } from "./settings-patch";
import { buildPercentPatch, raiseRateField } from "./helpers";
import type { Settings, UpsertSettingsMutation } from "./types";

/** The Spending raise's control: "Follow inflation" (no raise set) or a raise a year in
 *  dollars. Typing a rate sets it; the Follow inflation button clears it. */
export function RaiseControl({
  settings,
  upsertSettings,
  editable,
  className,
}: {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  editable: boolean;
  className: string;
}) {
  const followInflation = () =>
    upsertSettings.mutate(
      buildSettingsPatch(settings, { spendingRaise: null }),
    );
  return (
    <>
      <InlineEdit
        value={raiseRateField(settings.spendingRaise)}
        onSave={(v) => {
          const patch = buildPercentPatch(settings, "spendingRaise", v);
          if (patch) upsertSettings.mutate(patch);
        }}
        formatDisplay={(v) =>
          spendingRaiseText(v === "" ? null : Number(v) / 100, {
            asSaved: true,
          })
        }
        parseInput={(v) => v.replace(/[^0-9.-]/g, "")}
        type="number"
        className={className}
        isEditable={editable}
      />
      {editable && settings.spendingRaise != null && (
        <Button
          variant="ghost"
          size="xs"
          className="ml-1"
          onClick={followInflation}
        >
          {RAISE_WORDS.followInflation}
        </Button>
      )}
    </>
  );
}
