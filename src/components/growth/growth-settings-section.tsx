"use client";

import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import type {
  GrowthRates,
  SystemGlidePath,
} from "@/lib/config/growth-model.schema";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import { GrowthRatesEditor } from "./growth-rates-editor";
import type { MixSaveRows } from "./growth-draft";

export type GrowthSettingsSectionProps = {
  rates: GrowthRates;
  glidePaths: SystemGlidePath[];
  admin: boolean;
  pending: boolean;
  onSaveRates: (
    rows: { age: number; rate: string }[],
  ) => void | Promise<unknown>;
  onResetRates: () => void;
  onSaveGlidePath: (
    key: SystemGlidePath["key"],
    rows: MixSaveRows,
  ) => void | Promise<unknown>;
  onResetGlidePath: (key: SystemGlidePath["key"]) => void;
};

/** Settings' system-wide growth items: the fixed "Growth rate" table and the three glide
 *  paths. Each says how many profiles use it; a profile only picks, it never holds a copy. */
export function GrowthSettingsSection({
  rates,
  glidePaths,
  admin,
  pending,
  onSaveRates,
  onResetRates,
  onSaveGlidePath,
  onResetGlidePath,
}: GrowthSettingsSectionProps) {
  return (
    <div className="space-y-6">
      <GrowthRatesEditor
        rates={rates}
        editable={admin}
        pending={pending}
        onSave={onSaveRates}
        onReset={onResetRates}
      />
      {glidePaths.map((path) => (
        <GlidePathMixEditor
          key={path.key}
          title={`${SIMULATION_PRESET_LABELS[path.key]} glide path`}
          assetClasses={path.assetClasses}
          rows={path.rows}
          editable={admin}
          usedBy={path.usedBy}
          isShipped={path.isShipped}
          pending={pending}
          onSave={(rows) => onSaveGlidePath(path.key, rows)}
          onReset={() => onResetGlidePath(path.key)}
        />
      ))}
    </div>
  );
}
