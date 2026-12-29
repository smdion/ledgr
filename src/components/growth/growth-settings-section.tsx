"use client";

import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { BUILT_IN_MIX_TEXT } from "@/lib/config/display-labels/growth";
import type { SystemGlidePath } from "@/lib/config/growth-model.schema";
import { BuiltInMixAbout } from "./built-in-mix-about";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import type { MixSaveRows } from "./growth-draft";

export type GrowthSettingsSectionProps = {
  glidePaths: SystemGlidePath[];
  admin: boolean;
  pending: boolean;
  onSaveGlidePath: (
    key: SystemGlidePath["key"],
    rows: MixSaveRows,
  ) => void | Promise<unknown>;
  onResetGlidePath: (key: SystemGlidePath["key"]) => void;
};

/** Settings' three glide paths, the system-wide mixes a profile can choose. Each says how many
 *  profiles use it; a profile never holds a copy. */
export function GrowthSettingsSection({
  glidePaths,
  admin,
  pending,
  onSaveGlidePath,
  onResetGlidePath,
}: GrowthSettingsSectionProps) {
  return (
    <div className="space-y-6">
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
