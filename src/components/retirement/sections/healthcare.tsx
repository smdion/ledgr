/**
 * Healthcare panel: whether the Medicare surcharge is in the budget or on top of it.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { HEALTHCARE_TIPS } from "@/lib/config/display-labels/retirement-help";
import { RunBadge } from "../run-badge";
import type { Settings, UpsertSettingsMutation, IsEditable } from "./types";
import { buildSettingsPatch } from "./settings-patch";

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  isEditable: IsEditable;
};

export function HealthcareSection({
  settings,
  upsertSettings,
  isEditable,
}: Props) {
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Healthcare
        </h4>
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      <div className="grid grid-cols-1 gap-x-4 text-sm @xl:grid-cols-3">
        <div>
          <span className="text-muted">
            Medicare surcharge
            <HelpTip text={HEALTHCARE_TIPS.irmaaSurcharge} />
          </span>
          <div className="font-medium">
            <button
              onClick={() => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    irmaaOnTopOfBudget: !settings.irmaaOnTopOfBudget,
                  }),
                );
              }}
              disabled={!isEditable}
              className="bg-surface-elevated text-secondary rounded px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {settings.irmaaOnTopOfBudget
                ? "On top of my budget"
                : "In my budget"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
