"use client";

/**
 * The Changes by year panel with its notes: what the saved sets leave out
 * (account types this version doesn't know), what the last save's deleted
 * rows took with them, and each lump sum that picks no single account.
 */
import { useEffect, type ComponentProps } from "react";
import { skipToken } from "@tanstack/react-query";
import { trpc } from "@/lib/trpc";
import {
  categoriesWithTaxPreference,
  getDisplayConfig,
} from "@/lib/config/account-types";
import { taxTypeLabel } from "@/lib/config/display-labels";
import { unresolvedLumpSumNote } from "@/lib/config/display-labels/retirement-projection";
import { formatCurrency } from "@/lib/utils/format";
import type { ProjectionState } from "../projection-table-types";
import { EngineWarnings } from "../engine-warnings";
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
  const utils = trpc.useUtils();
  const listNotes = trpc.retirement.projectionOverrides.listUnknownTypeNotes;
  const profileId = props.state.retirementProfileId;
  const accumulation = listNotes.useQuery(
    profileId === null
      ? skipToken
      : { overrideType: "accumulation", profileId },
  );
  const decumulation = listNotes.useQuery(
    profileId === null
      ? skipToken
      : { overrideType: "decumulation", profileId },
  );
  const { saveProjectionOverrides: save, clearProjectionOverrides: clear } =
    props.state;
  // A save can delete a row that held such entries: read the notes again.
  useEffect(() => {
    if (save.data || clear.data)
      void utils.retirement.projectionOverrides.listUnknownTypeNotes.invalidate();
  }, [save.data, clear.data, utils]);
  const notes = [
    ...new Set([
      ...(accumulation.data ?? []),
      ...(decumulation.data ?? []),
      ...(save.data?.unknownTypeNotes ?? []),
      ...(clear.data?.unknownTypeNotes ?? []),
      ...unresolvedLumpSumNotes(props.state.result),
    ]),
  ];
  return (
    <div className="space-y-2">
      <EngineWarnings warnings={notes} />
      {/* Keyed by profile: a change being typed belongs to the profile it was opened on. */}
      <OverridesPanel key={profileId} {...props} />
    </div>
  );
}
