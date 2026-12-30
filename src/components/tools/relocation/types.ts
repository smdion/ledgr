/** Shared prop types for relocation sub-components extracted from
 *  tools/tools-content.tsx, read from what
 *  `projection.computeRelocationAnalysis` returns.
 */
import type { YearAdjustmentBudget } from "@/lib/pure/retirement/relocation.types";
import type { RouterOutputs } from "@/lib/trpc";
import type { RelocationMoveSource } from "@/lib/pure/retirement/relocation-move";
import type {
  MoveProblem,
  RelocationNote,
  RelocationReason,
} from "@/lib/config/relocation-reasons";

/** Each side's Budget Profile totals and contribution summary (non-null branch). */
export type RelocationScenarios = NonNullable<
  RouterOutputs["projection"]["computeRelocationAnalysis"]["scenarios"]
>;

/** Year-adjustment UI row (client-side only — server doesn't round-trip `id`). */
export type YearAdjustmentRow = {
  id: string;
  year: number;
  monthlyExpenses: number;
  budget?: YearAdjustmentBudget;
  notes?: string;
};

/** Large-purchase UI row (client-side only — server doesn't round-trip `id`). */
export type LargePurchaseRow = {
  id: string;
  name: string;
  purchasePrice: number;
  downPaymentPercent?: number;
  loanRate?: number;
  loanTermYears?: number;
  ongoingMonthlyCost?: number;
  saleProceeds?: number;
  purchaseYear: number;
};

/** Contribution profile list item from `trpc.contributionProfile.list`. Only
 *  the fields actually read by the selector UI are declared.
 */
export type ContributionProfileListItem = {
  id: number;
  name: string;
};

/** Year-by-year engine projection row returned by `computeRelocationFiProjection`, in today's dollars. */
export type EngineProjectionRow = {
  year: number;
  age: number;
  currentContribution: number;
  currentBalance: number;
  relocationContribution: number;
  relocationBalance: number;
  /** relocationBalance - currentBalance (negative = behind). */
  delta: number;
  /** Annual projected expenses for the relocation scenario. Table displays /12 as monthly. */
  relocationExpenses: number;
  /** Whether a YearAdjustment override applies this year. */
  hasAdjustment: boolean;
  /** Net one-time portfolio impact from large purchases this year (negative = loss). */
  largePurchaseImpact: number;
};

/** Single row in the blended projection (current path → relocation path at moveYear). */
type BlendedProjectionRow = {
  year: number;
  age: number;
  /** Portfolio balance at end of year (single blended-path value). */
  balance: number;
  contribution: number;
  /** Annual projected expenses. */
  expenses: number;
  phase: "current" | "relocation";
  hasAdjustment: boolean;
  largePurchaseImpact: number;
};

/** Engine-backed projection result from `computeRelocationFiProjection`, every amount in today's
 *  dollars. Shared by metrics-and-banner and projection-table.
 *  undefined = still loading; null = error or no retirement settings.
 */
export type RelocationEngineResult = {
  /** Both arms through relocationFiTargets, so the two can be compared; null when Social Security
   *  covers that arm's spending. The relocation's leaves out a purchase `move` skips. */
  relocationFiTarget: number | null;
  currentFiTarget: number | null;
  /** What the move adds to the FI target (below 0: takes off); a covered arm counts as 0. */
  fiTargetAdded: number;
  isViableNow: boolean;
  earliestRelocateAge: number | null;
  earliestRelocateYear: number | null;
  /** The portfolio going into the earliest safe move year; null when no year works. */
  recommendedPortfolioToRelocate: number | null;
  /** The plan's first retirement year, or the run's first year once retired. */
  retirementYear: number;
  /** Year-by-year accumulation rows from the engine — used by the two-column comparison table. */
  projectionRows: EngineProjectionRow[];
  /** The path of `move` (current path → relocation path). null when no move works. */
  blended: {
    rows: BlendedProjectionRow[];
    /** Portfolio balance at retirement age on this path. */
    balanceAtRetirement: number;
    /** What is wrong with this move; null when it works. */
    problem: MoveProblem | null;
  } | null;
  /** The year the move path switches: the planned move year, else the earliest safe move. */
  move: { year: number; source: RelocationMoveSource } | null;
  /** Each side's first working year at its FI target: the current run's and the move path's. */
  currentFiYear: number | null;
  relocationFiYear: number | null;
  /** What building the scenarios' inputs left out (the engine's input warnings), and each large
   *  purchase read differently. */
  notes: RelocationNote[];
  /** Why the projection reads the comparison differently from what was typed; the banner words them. */
  reasons: RelocationReason[];
};
