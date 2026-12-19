/** The Relocation tool's earliest safe move: the first of the current scenario's working years
 *  whose move still succeeds, each tried in order. A later move can be worse (it drops a sale's
 *  gain or a cheaper year dated before it), so no year is skipped. */
import type { EngineYearProjection } from "@/lib/pure/engine/types/index";
import { fiTargetNeed } from "@/lib/pure/net-worth/fi-target";

/** The earliest year the household can move and still have its plan hold,
 *  its age then, and the portfolio it needs going into that year. `holds` is
 *  the one verdict on a move in a year, the move year's banner's too. */
export function earliestSafeMove(
  holds: (moveYear: number) => boolean,
  currentAccRows: Pick<
    EngineYearProjection,
    "year" | "age" | "retirementBalance"
  >[],
  relocationFiTarget: number | null,
  engineBaseYear: number,
  currentAge: number,
  currentPayload: { portfolioTotal: number },
) {
  // "Now" is year 0, the snapshot's year, like every row the search returns.
  if (holds(engineBaseYear))
    return {
      earliestRelocateYear: engineBaseYear,
      earliestRelocateAge: Math.floor(currentAge),
      recommendedPortfolioToRelocate: currentPayload.portfolioTotal,
    };
  // Year 0 is judged above; each later row is the year after a row before it.
  const found = currentAccRows.findIndex(
    (row) => row.year > engineBaseYear && holds(row.year),
  );
  if (found < 0)
    return {
      earliestRelocateYear: null,
      earliestRelocateAge: null,
      recommendedPortfolioToRelocate: fiTargetNeed(relocationFiTarget),
    };
  const foundRow = currentAccRows[found]!;
  return {
    earliestRelocateYear: foundRow.year,
    earliestRelocateAge: Math.floor(foundRow.age),
    // The move starts foundRow.year: what's needed is the prior row's year-end balance.
    recommendedPortfolioToRelocate:
      currentAccRows[found - 1]!.retirementBalance,
  };
}
