"use client";

import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import {
  BUILT_IN_MIX_TEXT,
  SIMULATION_CENTRE_LABELS,
} from "@/lib/config/display-labels/growth";
import { Toggle } from "@/components/ui/toggle";
import { HelpTip } from "@/components/ui/help-tip";
import type {
  GrowthRates,
  SystemGlidePath,
} from "@/lib/config/growth-model.schema";
import { BuiltInMixAbout } from "./built-in-mix-about";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import { GrowthRatesSettings } from "./growth-rates-settings";
import type { MixSaveRows } from "./growth-draft";

export type GrowthSettingsSectionProps = {
  rates: GrowthRates;
  glidePaths: SystemGlidePath[];
  admin: boolean;
  pending: boolean;
  onSaveRates: (rows: { age: number; rate: string }[]) => Promise<unknown>;
  onResetRates: () => void;
  onCentreSimulation: (on: boolean) => void;
  onSaveGlidePath: (
    key: SystemGlidePath["key"],
    rows: MixSaveRows,
  ) => void | Promise<unknown>;
  onResetGlidePath: (key: SystemGlidePath["key"]) => void;
};

/** Settings' system-wide growth items: the growth rates (the shipped rule or a typed table), the
 *  switch that centres the Simulation on them, and the three glide paths. Each says how many
 *  profiles use it; a profile never holds a copy. */
export function GrowthSettingsSection({
  rates,
  glidePaths,
  admin,
  pending,
  onSaveRates,
  onResetRates,
  onCentreSimulation,
  onSaveGlidePath,
  onResetGlidePath,
}: GrowthSettingsSectionProps) {
  return (
    <div className="space-y-6">
      <GrowthRatesSettings
        rates={rates}
        editable={admin}
        pending={pending}
        onSave={onSaveRates}
        onReset={onResetRates}
      />
      <div className="flex items-center gap-2 text-sm">
        <Toggle
          isChecked={rates.centreSimulation}
          onChange={onCentreSimulation}
          label={SIMULATION_CENTRE_LABELS.label}
          disabled={!admin || pending}
        />
        <HelpTip text={SIMULATION_CENTRE_LABELS.tip} />
      </div>
      {glidePaths.map((path) => (
        <GlidePathMixEditor
          key={path.key}
          title={`${SIMULATION_PRESET_LABELS[path.key]} glide path`}
          assetClasses={path.assetClasses}
          rows={path.rows}
          editable={admin}
          usedBy={path.usedBy}
          about={
            <BuiltInMixAbout
              source={path.isOwnVersion ? null : path.published.source}
              limitedAges={path.limitedAges}
              shownFor={BUILT_IN_MIX_TEXT.shownFor(path.retirementAge)}
            />
          }
          editNote={
            path.isOwnVersion ? undefined : BUILT_IN_MIX_TEXT.savingYourOwn
          }
          goBack={
            path.isOwnVersion
              ? {
                  to: path.published.shortName,
                  onGoBack: () => onResetGlidePath(path.key),
                }
              : undefined
          }
          pending={pending}
          onSave={(rows) => onSaveGlidePath(path.key, rows)}
        />
      ))}
    </div>
  );
}
