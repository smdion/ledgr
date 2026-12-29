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
  isEditedOnCard,
} from "@/lib/config/display-labels/growth-picks";
import { GLIDE_PATH_PICKS } from "@/lib/config/glide-path-picks";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { RunBadge } from "@/components/retirement/run-badge";
import { BuiltInMixAbout } from "./built-in-mix-about";
import { ChoiceRowsEditor, type ChoiceRowsWrites } from "./choice-rows-editor";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import { OwnRatesAbout } from "./own-rates-about";
import { useChoiceSetUp } from "./use-choice-set-up";

export type ProfileGrowthCardProps = ChoiceRowsWrites & {
  model: ProfileGrowthModel;
  /** Where Settings edits the system paths, for the Edit links. */
  settingsHref: string;
  editable: boolean;
  /** The typed rates are the whole household's, so they need an admin. */
  ratesEditable: boolean;
  pending: boolean;
  onPick: (growthChoice: GlidePathKey) => void;
  onPickReturns: (source: ProfileGrowthModel["returns"]["source"]) => void;
};

/** A choice that is a built-in mix of its own: its mix comes from the row of the same key. */
const isSystemMix = (key: GlidePathKey) =>
  GLIDE_PATH_PICKS[key].mixFrom === key;

/** A Retirement profile's growth choice, with Custom's rows and the household's typed rates edited
 *  here. A choice whose rows aren't saved yet opens its editor, and the save makes the choice. The
 *  three built-in mixes are edited in Settings, and Money Guy has nothing to edit. The plan and the
 *  Simulation both grow at it. */
export function ProfileGrowthCard({
  model,
  settingsHref,
  editable,
  ratesEditable,
  pending,
  onPick,
  onPickReturns,
  onSaveCustom,
  onSaveRates,
}: ProfileGrowthCardProps) {
  const { growthChoice, ownRates, returns } = model;
  const setUp = useChoiceSetUp(model.needRows, onPick);
  // A lock taken while a choice is being set up hides its editor.
  const settingUp = editable ? setUp.choice : null;
  const rowsEditor = {
    model,
    editable,
    ratesEditable,
    pending,
    onSaveCustom,
    onSaveRates,
  };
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
          onChange={setUp.pick}
        />
        {growthChoice !== null && isSystemMix(growthChoice) && (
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
      {settingUp ? (
        <ChoiceRowsEditor
          key={`set-up-${settingUp}`}
          {...rowsEditor}
          choice={settingUp}
          onCancel={setUp.cancel}
        />
      ) : (
        isEditedOnCard(growthChoice) && (
          <ChoiceRowsEditor
            key={growthChoice}
            {...rowsEditor}
            choice={growthChoice}
          />
        )
      )}
      {settingUp ||
      growthChoice === null ||
      growthChoice === "custom" ? null : (
        <GlidePathMixEditor
          title={glidePathName(
            // Your rates have their own section above; the mix under them is Balanced's.
            growthChoice === "typedRates"
              ? GLIDE_PATH_PICKS.typedRates.mixFrom
              : growthChoice,
          )}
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
