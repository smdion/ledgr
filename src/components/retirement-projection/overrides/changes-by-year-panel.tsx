"use client";

/**
 * The Changes by year panel with the years that can't be read, and a note
 * for each lump sum that picks no single account.
 */
import type { ComponentProps } from "react";
import {
  categoriesWithTaxPreference,
  getDisplayConfig,
} from "@/lib/config/account-types";
import { taxTypeLabel } from "@/lib/config/display-labels";
import { unresolvedLumpSumNote } from "@/lib/config/display-labels/retirement-projection";
import { formatCurrency } from "@/lib/utils/format";
import type { ProjectionState } from "../projection-table-types";
import { EngineWarnings } from "../engine-warnings";
import { UnreadableYears } from "../unreadable-years";
import { OverridesPanel } from "./overrides-panel";

/** The run's note on each lump sum that picks no single account. */
function unresolvedLumpSumNotes(result: ProjectionState["result"]): string[] {
  return (result?.unresolvedLumpSums ?? []).map((lumpSum) =>
    unresolvedLumpSumNote(lumpSum, {
      amount: formatCurrency(lumpSum.amount),
      typeLabel: getDisplayConfig(lumpSum.category).displayLabel,
      sideLabel: categoriesWithTaxPreference().includes(lumpSum.category)
        ? taxTypeLabel(lumpSum.taxType)
        : null,
      parentLabel: lumpSum.parentCategory,
    }),
  );
}

export function ChangesByYearPanel(
  props: ComponentProps<typeof OverridesPanel>,
) {
  const profileId = props.state.retirementProfileId;
  const notes = [...new Set(unresolvedLumpSumNotes(props.state.result))];
  return (
    <div className="space-y-2">
      {profileId !== null &&
        (["accumulation", "decumulation"] as const).map((overrideType) => (
          <UnreadableYears
            key={overrideType}
            set={{ overrideType, profileId }}
          />
        ))}
      <EngineWarnings warnings={notes} />
      {/* Keyed by profile: a change being typed belongs to the profile it was opened on. */}
      <OverridesPanel key={profileId} {...props} />
    </div>
  );
}
