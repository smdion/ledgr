/** The Relocation tool's earliest safe move: the first of the current scenario's working years
 *  whose move works (`moveProblem`), each tried in order. A later move can be worse (it drops a sale's
 *  gain or a cheaper year dated before it), so no year is skipped. */
import type { EngineYearProjection } from "@/lib/pure/engine/types/index";
import type { Deflate } from "@/lib/pure/simulation/dollars";

/** The earliest year the household can move safely, its age then, and the
 *  portfolio it has going into that year, in today's dollars; all null when no
 *  year works. `works` is the one verdict on a move in a year, the move year's
 *  banner's too. */
export function earliestSafeMove(
  works: (moveYear: number) => boolean,
  currentAccRows: Pick<
    EngineYearProjection,
    "year" | "age" | "retirementBalance"
  >[],
  engineBaseYear: number,
  currentAge: number,
  currentPayload: { portfolioTotal: number },
  inTodaysDollars: Deflate,
) {
  // "Now" is year 0, the snapshot's year, like every row the search returns.
  if (works(engineBaseYear))
    return {
      earliestRelocateYear: engineBaseYear,
      earliestRelocateAge: Math.floor(currentAge),
      recommendedPortfolioToRelocate: currentPayload.portfolioTotal,
    };
  // Year 0 is judged above; each later row is the year after a row before it.
  const found = currentAccRows.findIndex(
    (row) => row.year > engineBaseYear && works(row.year),
  );
  if (found < 0)
    return {
      earliestRelocateYear: null,
      earliestRelocateAge: null,
      recommendedPortfolioToRelocate: null,
    };
  const foundRow = currentAccRows[found]!;
  // The move starts foundRow.year: what it starts with is the prior row's year-end balance.
  const before = currentAccRows[found - 1]!;
  return {
    earliestRelocateYear: foundRow.year,
    earliestRelocateAge: Math.floor(foundRow.age),
    recommendedPortfolioToRelocate: inTodaysDollars(
      before.retirementBalance,
      before.year,
      "end",
    ),
  };
}
