/**
 * The Roth Conversions switch of the Taxes in Retirement panel; while on, its target bracket and
 * whether conversions stop below the next Medicare surcharge cliff. Props in, one mutation out.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { Toggle } from "@/components/ui/toggle";
import { MEDICARE_SURCHARGE } from "@/lib/config/display-labels/plain-names";
import {
  MEDICARE_CONVERSION_LIMIT_TIP,
  ROTH_CONVERSIONS_TIP,
} from "@/lib/config/display-labels/retirement-help";
import type { Settings, UpsertSettingsMutation, IsEditable } from "./types";
import { buildSettingsPatch } from "./settings-patch";
import { rothTargetOf } from "./helpers";
import { ConversionRateOptions, savedRateValue } from "./rate-options";

type Props = {
  settings: Settings;
  upsertSettings: UpsertSettingsMutation;
  isEditable: IsEditable;
};

export function RothConversionsControl({
  settings,
  upsertSettings,
  isEditable,
}: Props) {
  return (
    <div>
      <span className="text-muted">
        Roth Conversions
        <HelpTip text={ROTH_CONVERSIONS_TIP} />
      </span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => {
            upsertSettings.mutate(
              buildSettingsPatch(settings, {
                enableRothConversions: !settings.enableRothConversions,
              }),
            );
          }}
          disabled={!isEditable}
          className={`rounded px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
            settings.enableRothConversions
              ? "bg-green-100 text-green-700"
              : "bg-surface-elevated text-muted"
          }`}
        >
          {settings.enableRothConversions ? "On" : "Off"}
        </button>
        {settings.enableRothConversions && (
          <select
            aria-label="Roth conversion target bracket"
            value={savedRateValue(settings.rothConversionTarget)}
            onChange={(e) => {
              upsertSettings.mutate(
                buildSettingsPatch(settings, {
                  rothConversionTarget: e.target.value || null,
                }),
              );
            }}
            disabled={!isEditable}
            className="rounded border px-1.5 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ConversionRateOptions
              saved={settings.rothConversionTarget}
              ceiling={rothTargetOf(settings.rothBracketTarget)}
            />
          </select>
        )}
      </div>
      {settings.enableRothConversions && (
        <div className="mt-1 flex items-center gap-1.5">
          <Toggle
            isChecked={settings.enableIrmaaAwareness}
            onChange={(checked) => {
              upsertSettings.mutate(
                buildSettingsPatch(settings, { enableIrmaaAwareness: checked }),
              );
            }}
            label={`${MEDICARE_SURCHARGE} conversion limit, 65+`}
            size="xs"
            disabled={!isEditable}
          />
          <HelpTip text={MEDICARE_CONVERSION_LIMIT_TIP} />
        </div>
      )}
    </div>
  );
}
