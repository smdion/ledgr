"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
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
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSaveCustom: (rows: MixSaveRows) => void | Promise<unknown>;
};

/** A Retirement profile's card for its own choice: its glide path (one of the three, or Custom
 *  with its own mix). The system items are edited in Settings. */
export function ProfileGrowthCard({
  model,
  settingsHref,
  editable,
  pending,
  onPick,
  onSaveCustom,
}: ProfileGrowthCardProps) {
  const isCustom = model.glidePath === "custom";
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
    </section>
  );
}
