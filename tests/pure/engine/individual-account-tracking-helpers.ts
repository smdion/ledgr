/** Shared by the individual-account-tracking parts. */
import type { EligibilityRecord } from "@/lib/pure/accounts/eligibility";

/** No account allows a penalized draw: what's "still excluded" is all of
 *  the exposure, and nothing caps what a category can reach. */
export function noAllowance(
  r: Omit<
    EligibilityRecord,
    | "penaltyExposedTradStillExcluded"
    | "penaltyExposedRothStillExcluded"
    | "penaltyExposedTotalStillExcluded"
    | "totalPenaltyExposedStillExcluded"
    | "reachableByCategory"
  >,
): EligibilityRecord {
  return {
    ...r,
    penaltyExposedTradStillExcluded: r.penaltyExposedTrad,
    penaltyExposedRothStillExcluded: r.penaltyExposedRoth,
    penaltyExposedTotalStillExcluded: r.penaltyExposedTotal,
    totalPenaltyExposedStillExcluded: r.totalPenaltyExposed,
    reachableByCategory: {},
  };
}
