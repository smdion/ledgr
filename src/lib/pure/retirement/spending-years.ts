/** Which retirement years spend. A leaf, so a page can read it without bundling the engine. */
import type {
  EngineDecumulationYear,
  EngineYearProjection,
} from "@/lib/pure/engine/types/index";

/** The plan's retirement years that spend (UD-01): a retired year 0 past mid-December has no
 *  share of its year left, so it isn't one. Yearly statistics over retirement read these. */
export function spendingYears(years: readonly EngineYearProjection[]) {
  return years.filter(
    (y): y is EngineDecumulationYear =>
      y.phase === "decumulation" && (y.proRateFraction ?? 1) > 0,
  );
}

/** The first of them: the sustainable withdrawal, the stated need, Coast FIRE's first-year
 *  check and the strategies' year-1 figures all read this year. */
export const firstSpendingYear = (years: readonly EngineYearProjection[]) =>
  spendingYears(years)[0];
