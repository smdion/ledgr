"use client";

import {
  GROWTH_CHIP_LABELS,
  type EditedOnCard,
} from "@/lib/config/display-labels/growth-picks";
import type {
  ProfileGrowthModel,
  TypedRate,
} from "@/lib/config/growth-model.schema";
import { GlidePathMixEditor } from "./glide-path-mix-editor";
import type { MixSaveRows } from "./growth-draft";
import { TypedRatesEditor } from "./typed-rates-editor";

export type ChoiceRowsWrites = {
  /** The editor stays open until the returned save settles, so a failed save keeps the typing. */
  onSaveCustom: (rows: MixSaveRows) => void | Promise<unknown>;
  onSaveRates: (rows: TypedRate[]) => Promise<unknown>;
};

/** The rows a growth choice is made of: a profile's Custom mix, or the household's typed rates.
 *  With `onCancel` the choice isn't made yet: it opens ready to type, and its save makes it. */
export function ChoiceRowsEditor({
  choice,
  model,
  editable,
  ratesEditable,
  pending,
  onCancel,
  onSaveCustom,
  onSaveRates,
}: ChoiceRowsWrites & {
  choice: EditedOnCard;
  model: ProfileGrowthModel;
  editable: boolean;
  /** The typed rates are the whole household's, so they need an admin. */
  ratesEditable: boolean;
  pending: boolean;
  onCancel?: () => void;
}) {
  return (
    <div className="space-y-1">
      {onCancel && (
        <p className="text-xs font-medium">
          {GROWTH_CHIP_LABELS.setUp[choice]}
        </p>
      )}
      {choice === "custom" ? (
        <GlidePathMixEditor
          title="Custom glide path"
          assetClasses={model.assetClasses}
          rows={model.customStart}
          editable={editable}
          pending={pending}
          onSave={onSaveCustom}
          onLeave={onCancel}
        />
      ) : (
        <TypedRatesEditor
          rates={model.typedRates}
          editable={ratesEditable}
          pending={pending}
          onSave={onSaveRates}
          onCancel={onCancel}
        />
      )}
    </div>
  );
}
