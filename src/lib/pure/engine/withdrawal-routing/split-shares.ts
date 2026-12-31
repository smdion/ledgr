/** Percentage routing's shares: each account's split as its part of the
 *  year's resolved splits, so a year draws its need whatever they sum to. */
import type { AccountCategory } from "../../../config/account-types";
import {
  buildCategoryRecord,
  getAllCategories,
} from "../../../config/account-types";
import type { ProjectionReason } from "../../../config/projection-notes";

/** Off 100% by less than this is rounding in the stored splits. */
const SUM_TOLERANCE = 1e-6;

/** Each account's share of the year's need: need × split / Σsplit, a
 *  negative or missing split counted as 0, one warning saying how splits that
 *  don't stand as they are were read. All at 0%: all shares 0. */
export function splitShares(
  splits: Record<AccountCategory, number>,
  warnings: ProjectionReason[],
): Record<AccountCategory, number> {
  const counted = buildCategoryRecord((c) => (splits[c] > 0 ? splits[c] : 0));
  const belowZero = getAllCategories().filter((c) => splits[c] < 0);
  const total = getAllCategories().reduce((t, c) => t + counted[c], 0);
  const sum = Math.abs(total - 1) <= SUM_TOLERANCE ? 1 : total;
  if (sum !== 1 || belowZero.length > 0)
    warnings.push({ kind: "withdrawal-splits-off", sum, belowZero });
  if (sum > 0) for (const c of getAllCategories()) counted[c] /= sum;
  return counted;
}
