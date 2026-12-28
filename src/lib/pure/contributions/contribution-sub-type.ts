/** A contribution's sub-type: its own, else its tracked account's. */
import { hasOwnSubTypeDisplay } from "@/lib/config/account-types";
import type { PaycheckContributionRow } from "./paycheck-contribution-row";

/** The sub-type a contribution counts by. One saved with none takes its tracked account's when
 *  Ledgr treats that kind on its own, as a stock plan's discount: the money goes into that
 *  account. Any other sub-type only names where an account's money came from ("Rollover"), and
 *  this year's contribution isn't that. */
export function contributionSubType(
  row: Pick<PaycheckContributionRow, "accountType"> & {
    subType?: string | null;
  },
  trackedSubType: string | null | undefined,
): string | null {
  if (row.subType) return row.subType;
  return trackedSubType && hasOwnSubTypeDisplay(row.accountType, trackedSubType)
    ? trackedSubType
    : null;
}
