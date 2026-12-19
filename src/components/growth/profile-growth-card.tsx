"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  SIMULATION_PRESET_LABELS,
  glidePathName,
} from "@/lib/config/display-labels/retirement-projection";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import { GROWTH_CARD_ANCHOR } from "@/lib/config/growth-links";
import { MIX_CHIP_LABELS } from "@/lib/config/display-labels/simulation";
import { RunBadge } from "@/components/retirement/run-badge";
import { BuiltInMixAbout } from "./built-in-mix-about";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import type { MixSaveRows } from "./growth-draft";
import { OwnRatesAbout } from "./own-rates-about";

export type ProfileGrowthCardProps = {
  model: ProfileGrowthModel;
  /** Where Settings edits the system paths and the table, for the Edit links. */
  settingsHref: string;
  editable: boolean;
  pending: boolean;
  onPick: (glidePath: ProfileGrowthModel["glidePath"]) => void;
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSaveCustom: (rows: MixSaveRows) => void | Promise<unknown>;
};

/** A Retirement profile's Mix section: it picks one of the five mixes and edits only Custom's
 *  rows. The three built-in mixes are edited in Settings, and Money Guy has nothing to edit. The
 *  mix drives only the Simulation. */
export function ProfileGrowthCard({
  model,
  settingsHref,
  editable,
  pending,
  onPick,
  onSaveCustom,
}: ProfileGrowthCardProps) {
  const isCustom = model.glidePath === "custom";
  const { ownRates } = model;
  return (
    <section
      id={GROWTH_CARD_ANCHOR}
      aria-label={MIX_CHIP_LABELS.mix}
      className="space-y-3"
    >
      <div className="flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          {MIX_CHIP_LABELS.mix}
        </h4>
        <RunBadge simulationOnly />
        <div className="flex-1 border-t" />
      </div>
      <div>
        <SegmentedControl
          ariaLabel="Glide path"
          value={model.glidePath}
          disabled={!editable || pending}
          options={SIMULATION_PRESET_KEYS.map((key) => ({
            value: key,
            label: SIMULATION_PRESET_LABELS[key],
          }))}
          onChange={onPick}
        />
        {!isCustom && !ownRates && (
          <a
            href={settingsHref}
            className="text-caption text-muted ml-2 underline"
          >
            {MIX_CHIP_LABELS.builtInEditedInSettings}
          </a>
        )}
      </div>
      {isCustom ? (
        <GlidePathMixEditor
          title="Custom glide path"
          assetClasses={model.assetClasses}
          rows={model.customRows ?? model.rows}
          editable={editable}
          pending={pending}
          onSave={onSaveCustom}
        />
      ) : (
        <GlidePathMixEditor
          title={glidePathName(model.glidePath)}
          assetClasses={model.assetClasses}
          rows={model.rows}
          about={
            <>
              {ownRates && (
                <OwnRatesAbout
                  ownRates={ownRates}
                  typedTable={model.rates.rateSource === "table"}
                />
              )}
              {model.rows.length > 0 && (
                <BuiltInMixAbout
                  source={model.source}
                  limitedAges={model.limitedAges}
                />
              )}
            </>
          }
          editable={false}
          pending={pending}
          onSave={onSaveCustom}
        />
      )}
    </section>
  );
}
