/** The withdrawal figures every surface words: year 1's is one engine row's figure. */
import { firstSpendingYear } from "@/lib/pure/engine";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";

/**
 * The sustainable withdrawal in the first year that spends, in that year's dollars and in
 * today's by that row's own price level. Null when no year spends.
 */
export function yearOneWithdrawal(
  result: Pick<ProjectionResult, "projectionByYear" | "sustainableWithdrawal">,
) {
  const spends = firstSpendingYear(result.projectionByYear);
  if (!spends) return null;
  const nominal = result.sustainableWithdrawal;
  return { year: spends.year, nominal, today: nominal / spends.priceLevel };
}
