// The Tax buckets slice badge: whether a slice is penalty-free, or the penalty it pays.
import type { AccountCategory } from "@/lib/config/account-types";
import { earlyWithdrawalPenaltyRate } from "@/lib/config/early-withdrawal-penalty-rate";
import { formatPercent } from "@/lib/utils/format";

/** "penalty-free", or the rate a locked slice of this type pays. */
export function slicePenaltyBadge(
  penaltyFree: boolean,
  category: AccountCategory,
): string {
  if (penaltyFree) return "penalty-free";
  return `${formatPercent(earlyWithdrawalPenaltyRate(category), 0)} penalty`;
}
