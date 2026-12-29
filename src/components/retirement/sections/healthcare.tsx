/**
 * Healthcare panel: whether conversions stop below an IRMAA cliff, and whether
 * the surcharge is in the budget or on top of it.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { MEDICARE_SURCHARGE } from "@/lib/config/display-labels/plain-names";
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
            {MEDICARE_SURCHARGE} conversion limit, 65+
            <HelpTip text={HEALTHCARE_TIPS.irmaa} />
          </span>
          <div className="font-medium">
            <button
              onClick={() => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    enableIrmaaAwareness: !settings.enableIrmaaAwareness,
                  }),
                );
              }}
              disabled={!isEditable}
              className={`rounded px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                settings.enableIrmaaAwareness
                  ? "bg-green-100 text-green-700"
                  : "bg-surface-elevated text-muted"
              }`}
            >
              {settings.enableIrmaaAwareness ? "On" : "Off"}
            </button>
          </div>
        </div>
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
