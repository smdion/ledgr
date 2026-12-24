/** The Relocation FI projection's two tables: the move-now comparison and the path that moves
 *  in a year. */
import type {
  EngineAccumulationYear,
  ProjectionResult,
} from "@/lib/pure/engine/types";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";

type AccumulationRow = Pick<
  EngineAccumulationYear,
  | "year"
  | "age"
  | "retirementBalance"
  | "totalEmployee"
  | "totalEmployer"
  | "projectedExpenses"
>;

/** The two-column table's rows: each working year of the current run beside the move-now run's. */
export function comparisonRows(
  currentAccRows: readonly AccumulationRow[],
  relocAccRows: readonly AccumulationRow[],
  adjustmentYears: ReadonlySet<number>,
  largePurchaseImpactByYear: ReadonlyMap<number, number>,
) {
  const currentAccRowsByYear = new Map(currentAccRows.map((r) => [r.year, r]));
  return relocAccRows
    .map((relocRow) => {
      const currentRow = currentAccRowsByYear.get(relocRow.year);
      if (!currentRow) return null;
      return {
        year: relocRow.year,
        age: Math.floor(relocRow.age),
        currentContribution:
          currentRow.totalEmployee + currentRow.totalEmployer,
        currentBalance: currentRow.retirementBalance,
        relocationContribution: relocRow.totalEmployee + relocRow.totalEmployer,
        relocationBalance: relocRow.retirementBalance,
        delta: relocRow.retirementBalance - currentRow.retirementBalance,
        relocationExpenses: relocRow.projectedExpenses,
        hasAdjustment: adjustmentYears.has(relocRow.year),
        largePurchaseImpact: largePurchaseImpactByYear.get(relocRow.year) ?? 0,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
}

/** The path that moves in `moveYear`: the current scenario's years before it, the relocation's
 *  from it. */
export function blendedPath(
  run: Pick<ProjectionResult, "projectionByYear">,
  moveYear: number,
  adjustmentYears: ReadonlySet<number>,
  largePurchaseImpactByYear: ReadonlyMap<number, number>,
) {
  const accRows = run.projectionByYear.filter(
    (r) => r.phase === "accumulation",
  );
  const blendedRows = accRows.map((row) => {
    const moved = row.year >= moveYear;
    return {
      year: row.year,
      age: Math.floor(row.age),
      balance: row.retirementBalance,
      contribution: row.totalEmployee + row.totalEmployer,
      expenses: row.projectedExpenses,
      phase: moved ? ("relocation" as const) : ("current" as const),
      hasAdjustment: moved && adjustmentYears.has(row.year),
      largePurchaseImpact: moved
        ? (largePurchaseImpactByYear.get(row.year) ?? 0)
        : 0,
    };
  });
  const balanceAtRetirement = accRows.at(-1)?.retirementBalance ?? 0;
  const succeeds = assessPlan(run).succeeded;
  return { rows: blendedRows, balanceAtRetirement, succeeds };
}
