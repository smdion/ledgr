"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  SIMULATION_PRESET_LABELS,
  glidePathName,
} from "@/lib/config/display-labels/glide-path-names";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import { GROWTH_CARD_ANCHOR } from "@/lib/config/growth-links";
import {
  GROWTH_CHIP_LABELS,
  RETURNS_PICK_LABELS,
} from "@/lib/config/display-labels/growth-picks";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { RunBadge } from "@/components/retirement/run-badge";
import { BuiltInMixAbout } from "./built-in-mix-about";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import type { MixSaveRows } from "./growth-draft";
import { OwnRatesAbout } from "./own-rates-about";

export type ProfileGrowthCardProps = {
  model: ProfileGrowthModel;
  /** Where Settings edits the system paths, for the Edit links. */
  settingsHref: string;
  editable: boolean;
  pending: boolean;
  onPick: (growthChoice: GlidePathKey) => void;
  onPickReturns: (source: ProfileGrowthModel["returns"]["source"]) => void;
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSaveCustom: (rows: MixSaveRows) => void | Promise<unknown>;
};

/** A Retirement profile's growth choice: one of the five, with only Custom's rows edited here. The
 *  three built-in mixes are edited in Settings, and Money Guy has nothing to edit. The plan and the
 *  Simulation both grow at it. */
export function ProfileGrowthCard({
  model,
  settingsHref,
  editable,
  pending,
  onPick,
  onPickReturns,
  onSaveCustom,
}: ProfileGrowthCardProps) {
  const { growthChoice, ownRates, returns } = model;
  const isCustom = growthChoice === "custom";
  return (
    <section
      id={GROWTH_CARD_ANCHOR}
      aria-label={GROWTH_CHIP_LABELS.label}
      className="space-y-3"
    >
      <div className="flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          {GROWTH_CHIP_LABELS.label}
        </h4>
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      <div>
        <SegmentedControl
          ariaLabel={GROWTH_CHIP_LABELS.label}
          value={growthChoice}
          disabled={!editable || pending}
          options={SIMULATION_PRESET_KEYS.map((key) => ({
            value: key,
            label: SIMULATION_PRESET_LABELS[key],
          }))}
          onChange={onPick}
        />
        {growthChoice !== null && !isCustom && !ownRates && (
          <a
            href={settingsHref}
            className="text-caption text-muted ml-2 underline"
          >
            {GROWTH_CHIP_LABELS.builtInEditedInSettings}
          </a>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-muted font-semibold tracking-wider uppercase">
          {RETURNS_PICK_LABELS.returns}
        </span>
        <SegmentedControl
          ariaLabel={RETURNS_PICK_LABELS.returns}
          value={returns.source}
          disabled={!editable || pending || returns.unusedBecause !== null}
          options={RETURN_SOURCES.map((key) => ({
            value: key,
            label: RETURNS_PICK_LABELS.sources[key],
          }))}
          onChange={onPickReturns}
        />
        <span className="text-caption text-muted">
          {returns.unusedBecause
            ? RETURNS_PICK_LABELS.unusedBecause[returns.unusedBecause]
            : RETURNS_PICK_LABELS.tip}
        </span>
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
      ) : growthChoice === null ? null : (
        <GlidePathMixEditor
          title={glidePathName(growthChoice)}
          assetClasses={model.assetClasses}
          rows={model.rows}
          about={
            <>
              {ownRates && <OwnRatesAbout ownRates={ownRates} />}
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
