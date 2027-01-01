import {
  CONTRIBUTION_PROFILE_PLACE,
  SALARY_PROFILE_PLACE,
} from "@/lib/config/profile-tabs";
import type { RetirementData } from "@/server/services/projection/engine-payload/load";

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
