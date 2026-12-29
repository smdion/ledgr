/** The relocation move the page shows: the year its move path switches (the planned move year, else
 *  the earliest safe move), and the figures read from the runs its table's columns show. */
import type { RelocationReason } from "@/lib/config/relocation-reasons";
import { firstProjectedYear } from "@/lib/pure/advice/milestones/milestones.shared";
import { isWorkingYear } from "@/lib/pure/engine";
import type {
  EngineAccumulationYear,
  ProjectionInput,
  ProjectionResult,
} from "@/lib/pure/engine/types";
import { fiTargetNeed } from "@/lib/pure/net-worth/fi-target";
import {
  steadyStateMonthly,
  type precomputePurchases,
} from "@/lib/pure/retirement/relocation";
import { purchasesOfMove } from "@/lib/pure/retirement/relocation-move-purchases";
import { moveProblem } from "@/lib/pure/retirement/relocation-move-verdict";
import { purchaseImpactByYear } from "@/lib/pure/retirement/relocation-purchase-cash";
import { pricesAt, type PlanPrices } from "@/lib/pure/simulation/dollars";
import { roundToCents, sumBy } from "@/lib/utils/math";

export type RelocationMoveSource = "planned" | "earliest";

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
 *  from it. `stay` is the run with no move. */
export function blendedPath(
  run: Pick<ProjectionResult, "projectionByYear">,
  stay: Pick<ProjectionResult, "projectionByYear">,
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
  const problem = moveProblem(run, stay, moveYear, largePurchaseImpactByYear);
  return { rows: blendedRows, balanceAtRetirement, problem };
}

type Year = { year: number; age: number };

/** The first working year whose closing balance meets a target in today's dollars, at that
 *  December's prices; year 0 counts. */
function yearAtTarget(
  years: readonly (Year & { balance: number })[],
  target: number | null,
  prices: PlanPrices,
): number | null {
  const need = fiTargetNeed(target);
  return (
    firstProjectedYear(
      years,
      prices.planStart.year,
      (y) => y.balance >= need * pricesAt(prices, y.year, "end"),
    )?.year ?? null
  );
}

/** The move the page shows: the planned year, else the earliest safe move; null when none works. */
export function shownMove(
  plannedYear: number | null,
  earliestYear: number | null,
): { year: number; source: RelocationMoveSource } | null {
  if (plannedYear !== null) return { year: plannedYear, source: "planned" };
  if (earliestYear !== null) return { year: earliestYear, source: "earliest" };
  return null;
}

/** Each side's FI year, the purchases' net cash on the move path and why the path reads as it
 *  does. The move path is the shown move's run, else (no move works) the move-now relocation run.
 *  It holds working years only, so cash after retirement isn't in the purchases' figure. */
export function relocationMoveFigures(input: {
  move: ReturnType<typeof shownMove>;
  run: { yearZero: number; retirementYear: number };
  rows: readonly (Year & {
    currentBalance: number;
    relocationBalance: number;
    largePurchaseImpact: number;
  })[];
  blendedRows:
    | readonly (Year & {
        balance: number;
        largePurchaseImpact: number;
      })[]
    | null;
  fiTargets: { current: number | null; relocation: number | null };
  prices: PlanPrices;
}) {
  const { move, rows, fiTargets, prices } = input;
  const movePath =
    input.blendedRows ??
    rows.map((r) => ({ ...r, balance: r.relocationBalance }));
  const currentPath = rows.map((r) => ({ ...r, balance: r.currentBalance }));
  const relocationFiYear = yearAtTarget(movePath, fiTargets.relocation, prices);
  const reasons: RelocationReason[] = [];
  if (movePath.length > 0 && relocationFiYear === null)
    reasons.push({
      kind: "fi-not-reached-by-retirement",
      moveYear: move?.year ?? null,
    });
  // A move by year 0 runs on the relocation run from its first year, so only a later one is late.
  if (
    move !== null &&
    move.year > input.run.yearZero &&
    !isWorkingYear(input.run, move.year)
  )
    reasons.push({ kind: "move-after-retirement", moveYear: move.year });
  return {
    currentFiYear: yearAtTarget(currentPath, fiTargets.current, prices),
    relocationFiYear,
    purchaseHit: roundToCents(sumBy(movePath, (y) => -y.largePurchaseImpact)),
    reasons,
  };
}

/** The FI projection's tables and the move's figures, from its runs: the current run's and the
 *  move-now run's working years, the run with no move (`stay`) and the run of a move in a year
 *  (`moveRun`). The FI target counts
 *  the purchases the move makes; the reasons name each one a move leaves out (`skippedBy`). */
export function relocationMove(input: {
  plannedYear: number | null;
  earliestYear: number | null;
  run: Pick<ProjectionInput, "retirementYear">;
  yearZero: number;
  stay: Pick<ProjectionResult, "projectionByYear">;
  moveRun: (moveYear: number) => Pick<ProjectionResult, "projectionByYear">;
  accumulation: {
    current: readonly AccumulationRow[];
    relocation: readonly AccumulationRow[];
  };
  adjustmentYears: ReadonlySet<number>;
  skippedBy: (...moveYears: (number | null)[]) => RelocationReason[];
  purchases: ReturnType<typeof precomputePurchases>;
  /** Both arms' FI targets, with the relocation's purchases costing this much a month. */
  fiTargetsFor: (purchaseMonthlyCost: number) => {
    current: number | null;
    relocation: number | null;
  };
  prices: PlanPrices;
}) {
  const { plannedYear, earliestYear, adjustmentYears, purchases } = input;
  const impact = purchaseImpactByYear(purchases);
  const move = shownMove(plannedYear, earliestYear);
  // No move works: the table shows a move now, which makes every purchase.
  const purchaseMonthlyCost = steadyStateMonthly(
    purchases,
    move === null
      ? purchases
      : purchasesOfMove(purchases, move.year, input.yearZero),
  );
  const fiTargets = input.fiTargetsFor(purchaseMonthlyCost);
  const projectionRows = comparisonRows(
    input.accumulation.current,
    input.accumulation.relocation,
    adjustmentYears,
    impact,
  );
  const blended =
    move === null
      ? null
      : blendedPath(
          input.moveRun(move.year),
          input.stay,
          move.year,
          adjustmentYears,
          impact,
        );
  const figures = relocationMoveFigures({
    move,
    run: { yearZero: input.yearZero, retirementYear: input.run.retirementYear },
    rows: projectionRows,
    blendedRows: blended?.rows ?? null,
    fiTargets,
    prices: input.prices,
  });
  const skipped = input.skippedBy(plannedYear, earliestYear);
  return {
    projectionRows,
    blended,
    move,
    purchaseMonthlyCost,
    // The banners name it; a retired household's reads as the run's first year.
    retirementYear: Math.max(input.run.retirementYear, input.yearZero),
    currentFiTarget: fiTargets.current,
    relocationFiTarget: fiTargets.relocation,
    ...figures,
    reasons: [...skipped, ...figures.reasons],
  };
}
