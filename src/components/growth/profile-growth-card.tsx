"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { GROWTH_CHOICE_LABELS } from "@/lib/config/display-labels/simulation";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { GROWTH_CHOICES } from "@/lib/constants/growth-choice";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import { formatPercent } from "@/lib/utils/format";
import { GROWTH_CARD_ANCHOR } from "@/lib/config/growth-links";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import type { MixSaveRows } from "./growth-draft";

export type ProfileGrowthCardProps = {
  model: ProfileGrowthModel;
  /** Where Settings edits the system paths and the table, for the Edit links. */
  settingsHref: string;
  editable: boolean;
  pending: boolean;
  onPick: (glidePath: ProfileGrowthModel["glidePath"]) => void;
  onGrowth: (growth: ProfileGrowthModel["growth"]) => void;
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSaveCustom: (rows: MixSaveRows) => void | Promise<unknown>;
};

/** Retirement's card for the active profile's own choices: its glide path (one of the three,
 *  or Custom with its own mix) and what it grows at. The system items are edited in Settings. */
export function ProfileGrowthCard({
  model,
  settingsHref,
  editable,
  pending,
  onPick,
  onGrowth,
  onSaveCustom,
}: ProfileGrowthCardProps) {
  const isCustom = model.glidePath === "custom";
  const nowRate = model.rates.now[model.growth];
  return (
    <section
      id={GROWTH_CARD_ANCHOR}
      aria-label="Growth and glide path"
      className="space-y-3"
    >
      <div>
        <div className="text-label text-muted mb-1 font-medium">Glide path</div>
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
        {!isCustom && (
          <a
            href={settingsHref}
            className="text-caption ml-2 text-blue-600 underline"
          >
            Edit this glide path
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
          title={`${SIMULATION_PRESET_LABELS[model.glidePath]} glide path`}
          assetClasses={model.assetClasses}
          rows={model.rows}
          editable={false}
          pending={pending}
          onSave={onSaveCustom}
        />
      )}
      <div>
        <div className="text-label text-muted mb-1 font-medium">Growth</div>
        <SegmentedControl
          ariaLabel="Growth"
          value={model.growth}
          disabled={!editable || pending}
          options={GROWTH_CHOICES.map((choice) => ({
            value: choice,
            label: GROWTH_CHOICE_LABELS[choice],
          }))}
          onChange={onGrowth}
        />
        <p className="text-caption text-muted mt-1">
          {nowRate === null
            ? "No growth rate applies at your age."
            : `${formatPercent(Number(nowRate), 1)} growth rate now.`}
        </p>
      </div>
    </section>
  );
}
