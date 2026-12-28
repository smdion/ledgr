/**
 * Healthcare Cost Awareness panel. Holds the IRMAA awareness toggle, ACA
 * subsidy awareness toggle,
 * and conditional household-size selector.
 */
"use client";

import { useId } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { HEALTHCARE_TIPS } from "@/lib/config/display-labels/retirement-help";
import { RunBadge } from "../run-badge";
import type { Settings, UpsertSettingsMutation, IsEditable } from "./types";
import { buildSettingsPatch } from "./settings-patch";
import { HOUSEHOLD_SIZE_MAX } from "@/lib/config/aca-tables";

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
  const id = useId();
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
            IRMAA conversion limit (65+)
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
            IRMAA surcharge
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
        <div>
          <span className="text-muted">
            ACA cliff warning (Pre-65)
            <HelpTip text={HEALTHCARE_TIPS.acaSubsidy} />
          </span>
          <div className="font-medium">
            <button
              onClick={() => {
                upsertSettings.mutate(
                  buildSettingsPatch(settings, {
                    enableAcaAwareness: !settings.enableAcaAwareness,
                  }),
                );
              }}
              disabled={!isEditable}
              className={`rounded px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                settings.enableAcaAwareness
                  ? "bg-green-100 text-green-700"
                  : "bg-surface-elevated text-muted"
              }`}
            >
              {settings.enableAcaAwareness ? "On" : "Off"}
            </button>
          </div>
        </div>
        {settings.enableAcaAwareness && (
          <div>
            <label htmlFor={`${id}-household-size`} className="text-muted">
              Household Size
            </label>
            <div className="font-medium">
              <select
                id={`${id}-household-size`}
                value={String(settings.householdSize)}
                onChange={(e) => {
                  upsertSettings.mutate(
                    buildSettingsPatch(settings, {
                      householdSize: parseInt(e.target.value, 10),
                    }),
                  );
                }}
                disabled={!isEditable}
                className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                {Array.from({ length: HOUSEHOLD_SIZE_MAX }, (_, i) => (
                  <option key={i + 1} value={String(i + 1)}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
