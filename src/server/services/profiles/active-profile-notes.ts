/** Notes for a run that reads a saved pick under no id of its own and can't use that pick. */
import { UNREADABLE_SNAPSHOT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { isUnreadableRowId } from "@/lib/utils/stored-integer";
import { activeProfileNotes } from "@/server/data/active-profile";
import type { RetirementData } from "@/server/services/projection/engine-payload/load";

/** The note for a run that sent no snapshot while the saved pick isn't an id, so it read the
 *  latest. */
export function snapshotPickRunNotes(data: RetirementData): string[] {
  const pick = data.allAppSettings.find(
    (row) => row.key === SK_RETIREMENT_SNAPSHOT_ID,
  )?.value;
  return data.readUnder.snapshotId === undefined && isUnreadableRowId(pick)
    ? [UNREADABLE_SNAPSHOT_NOTE]
    : [];
}

/** A note per kind the run reads from the active setting (no id of its own)
 *  whose saved id names no profile, or isn't an id. */
export function activeProfileRunNotes(data: RetirementData): string[] {
  const rows = data.allAppSettings;
  const { contributionProfileId, salaryProfileId } = data.readUnder;
  return [
    ...(contributionProfileId === undefined
      ? activeProfileNotes(rows, "contribution", !!data.contributionProfileRow)
      : []),
    ...(salaryProfileId === undefined
      ? activeProfileNotes(rows, "salary", !!data.salaryProfileRow)
      : []),
  ];
}
