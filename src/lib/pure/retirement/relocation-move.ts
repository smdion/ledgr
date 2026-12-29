/** The relocation move the page shows: the year its move path switches (the planned move year, else
 *  the earliest safe move), and the figures read from the runs its table's columns show. */
import type { RelocationReason } from "@/lib/config/relocation-reasons";
import { firstProjectedYear } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  EngineAccumulationYear,
  ProjectionInput,
  ProjectionResult,
} from "@/lib/pure/engine/types";
import {
  fiTargetNeed,
  type relocationFiTargets,
} from "@/lib/pure/net-worth/fi-target";
import {
  ongoingMonthlyCost,
  type precomputePurchases,
} from "@/lib/pure/retirement/relocation";
import { purchasesOfMove } from "@/lib/pure/retirement/relocation-move-purchases";
import { moveProblem } from "@/lib/pure/retirement/relocation-move-verdict";
import { purchaseImpactByYear } from "@/lib/pure/retirement/relocation-purchase-cash";
import {
  pricesAt,
  runDeflator,
  type Deflate,
  type PlanPrices,
} from "@/lib/pure/simulation/dollars";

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

/** Each side's FI year, and why the move path reads as it does. The move path is the shown move's
 *  run, else (no move works) the move-now relocation run. Balances are in their own years'
 *  dollars. */
export function relocationMoveFigures(input: {
  move: ReturnType<typeof shownMove>;
  rows: readonly (Year & {
    currentBalance: number;
    relocationBalance: number;
  })[];
  blendedRows: readonly (Year & { balance: number })[] | null;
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
  return {
    currentFiYear: yearAtTarget(currentPath, fiTargets.current, prices),
    relocationFiYear,
    reasons,
  };
}

/** The table's rows and the move's path in today's dollars: a balance by its year's close, a flow
 *  by its year. */
function inTodaysDollars(
  rows: ReturnType<typeof comparisonRows>,
  path: ReturnType<typeof blendedPath> | null,
  deflate: Deflate,
) {
  const lastYear = path?.rows.at(-1)?.year;
  return {
    projectionRows: rows.map((r) => ({
      ...r,
      currentContribution: deflate(r.currentContribution, r.year),
      currentBalance: deflate(r.currentBalance, r.year, "end"),
      relocationContribution: deflate(r.relocationContribution, r.year),
      relocationBalance: deflate(r.relocationBalance, r.year, "end"),
      delta: deflate(r.delta, r.year, "end"),
      relocationExpenses: deflate(r.relocationExpenses, r.year),
      largePurchaseImpact: deflate(r.largePurchaseImpact, r.year),
    })),
    blended: path && {
      ...path,
      rows: path.rows.map((r) => ({
        ...r,
        balance: deflate(r.balance, r.year, "end"),
        contribution: deflate(r.contribution, r.year),
        expenses: deflate(r.expenses, r.year),
        largePurchaseImpact: deflate(r.largePurchaseImpact, r.year),
      })),
      // No working years: there is no balance at retirement to convert.
      balanceAtRetirement:
        lastYear === undefined
          ? path.balanceAtRetirement
          : deflate(path.balanceAtRetirement, lastYear, "end"),
    },
  };
}

/** The FI projection's tables and the move's figures, all in today's dollars, from its runs: the
 *  current run's and the move-now run's working years, the run with no move (`stay`) and the run of
 *  a move in a year (`moveRun`). The FI target counts the ongoing costs of the purchases the move
 *  makes; the reasons name each one a move leaves out (`skippedBy`). */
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
  /** Both arms' FI targets, with the relocation's purchases adding this much a month for good. */
  fiTargetsFor: (
    ongoingMonthly: number,
  ) => ReturnType<typeof relocationFiTargets>;
  prices: PlanPrices;
}) {
  const { plannedYear, earliestYear, adjustmentYears, purchases } = input;
  const impact = purchaseImpactByYear(purchases);
  const move = shownMove(plannedYear, earliestYear);
  // No move works: the table shows a move now, which makes every purchase.
  const made =
    move === null
      ? purchases
      : purchasesOfMove(purchases, move.year, input.yearZero);
  const fiTargets = input.fiTargetsFor(ongoingMonthlyCost(made));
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
    rows: projectionRows,
    blendedRows: blended?.rows ?? null,
    fiTargets,
    prices: input.prices,
  });
  // A planned move that skips a purchase is refused (relocationRefusal); the earliest one can.
  const skipped = input.skippedBy(earliestYear);
  return {
    // Converted once, after the FI years are found on the runs' own dollars.
    ...inTodaysDollars(projectionRows, blended, runDeflator(input.prices)),
    move,
    // The banners name it; a retired household's reads as the run's first year.
    retirementYear: Math.max(input.run.retirementYear, input.yearZero),
    currentFiTarget: fiTargets.current,
    relocationFiTarget: fiTargets.relocation,
    fiTargetAdded: fiTargets.added,
    ...figures,
    reasons: [...skipped, ...figures.reasons],
  };
}
