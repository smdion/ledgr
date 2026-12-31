/** Notes for a run that reads a saved pick under no id of its own and can't use that pick. */
import { UNREADABLE_SNAPSHOT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import {
  CONTRIBUTION_PROFILE_PLACE,
  SALARY_PROFILE_PLACE,
} from "@/lib/config/profile-tabs";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { isUnreadableRowId } from "@/lib/utils/stored-integer";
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

/** A note per kind the run reads from the active profile (no id of its own) while none of that
 *  kind is active: the run counts none of its money. */
export function activeProfileRunNotes(data: RetirementData): string[] {
  const { contributionProfileId, salaryProfileId } = data.readUnder;
  return [
    ...(contributionProfileId === undefined && !data.contributionProfileRow
      ? [
          `No Contribution Profile is active, so no contributions are counted. Make one active on ${CONTRIBUTION_PROFILE_PLACE}.`,
        ]
      : []),
    ...(salaryProfileId === undefined && !data.salaryProfileRow
      ? [
          `No Salary Profile is active, so no salaries are counted. Make one active on ${SALARY_PROFILE_PLACE}.`,
        ]
      : []),
  ];
}
