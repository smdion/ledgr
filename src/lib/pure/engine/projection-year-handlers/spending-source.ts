import type { SpendingSourceFacts } from "../types/year-account-view";
import type { ProjectionInput } from "../types/projection-result";

/** Where a year's spending comes from, given the year retirement spending was seeded (null when
 *  working). A figure typed for a projected year of its phase wins; later years carry the latest
 *  one and name its year. */
export function spendingSourceOf(
  ctx: {
    input: Pick<ProjectionInput, "asOfDate">;
    budgetOverrideMap: ReadonlyMap<number, number>;
  },
  seedYear: number | null,
  year: number,
): SpendingSourceFacts {
  const { input, budgetOverrideMap } = ctx;
  // The phase's first projected year: a figure typed before it isn't spent, so it carries nothing.
  const phaseStart = seedYear ?? input.asOfDate.getFullYear();
  if (budgetOverrideMap.has(year) && year >= phaseStart)
    return { spendingSource: "typed" };
  const earlier = [...budgetOverrideMap.keys()].filter(
    (y) => y >= phaseStart && y < year,
  );
  if (earlier.length > 0)
    return { spendingSource: "carried", carriedFromYear: Math.max(...earlier) };
  return { spendingSource: "budget" };
}
