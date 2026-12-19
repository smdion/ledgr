/** One-time expenses: after-tax money a working year pays once from retirement money, drawn
 *  beside its gap-year spending need and RMDs (gap-year-draw.ts). A retirement year, or a year
 *  outside the projection, doesn't charge one: the run lists it as uncharged. */
import { roundToCents, sumBy } from "../../utils/math";
import { RESIDUAL_TOLERANCE } from "./gross-up-search";
import type { EngineYearProjection, ProjectionInput } from "./types";
import type { DrawIncome, SolverFigures } from "./types/withdrawal-solver";
import type {
  OneTimeExpenseDraw,
  UnchargedOneTimeExpense,
} from "./types/year-overrides";

/** The year's one-time expenses, summed; $0 in a year with none. */
export function oneTimeExpenseOf(
  input: Pick<ProjectionInput, "oneTimeExpenses">,
  year: number,
): number {
  const due = (input.oneTimeExpenses ?? []).filter((e) => e.year === year);
  return roundToCents(sumBy(due, (e) => Math.max(0, e.amount)));
}

/** What an expense adds to the draw's income, by stream: the whole sizing's less the spending's
 *  own (`alone`; null: the spending draws nothing that repeats through the year). */
export function incomeBeyond(
  { priced: whole }: Pick<SolverFigures, "priced">,
  alone: Pick<SolverFigures, "priced"> | null,
): DrawIncome {
  const beyond = (stream: keyof SolverFigures["priced"]) =>
    alone ? whole[stream] - alone.priced[stream] : whole[stream];
  return {
    traditionalDraws: beyond("totalTraditionalWithdrawal"),
    rothTaxableGrowth: beyond("rothTaxableGrowth"),
    realizedGains: beyond("brokerageGainsPortion"),
  };
}

/**
 * The expense's part of the year's draw: what the draw asks beyond the spending's own (an RMD's
 * forced excess stays the year's), and what it delivers past that spending. So spending is paid
 * first, and the expense's cost is its withdrawal less what it was paid.
 */
export function oneTimeExpenseDraw(
  expense: number,
  draw: {
    /** The withdrawal the year's spending asks for alone, and what it delivers after tax. */
    spending: { targetWithdrawal: number; delivered: number };
    /** The year's whole draw: what it asked for, took and delivered after its whole cost. */
    targetWithdrawal: number;
    withdrawal: number;
    delivered: number;
  },
): OneTimeExpenseDraw {
  if (expense === 0)
    return { need: 0, withdrawal: 0, taxCost: 0, unmetNeed: 0 };
  const asked = Math.min(draw.withdrawal, draw.targetWithdrawal);
  const withdrawal = Math.max(0, asked - draw.spending.targetWithdrawal);
  const left = Math.max(0, draw.delivered - draw.spending.delivered);
  // Within the cent the gross-up's search stops at, a need is met.
  const met = roundToCents(expense - left) <= RESIDUAL_TOLERANCE;
  const paid = met ? expense : left;
  return {
    need: expense,
    withdrawal: roundToCents(withdrawal),
    taxCost: roundToCents(Math.max(0, withdrawal - paid)),
    unmetNeed: roundToCents(expense - paid),
  };
}

/** The one-time expenses no year charged, each with its reason: its year is a retirement year,
 *  or outside the projection. */
export function unchargedOneTimeExpenses(
  input: Pick<ProjectionInput, "oneTimeExpenses">,
  years: readonly EngineYearProjection[],
): UnchargedOneTimeExpense[] {
  const charged = new Set(
    years.filter((y) => y.oneTimeExpense).map((y) => y.year),
  );
  return (input.oneTimeExpenses ?? [])
    .filter((e) => e.amount > 0 && !charged.has(e.year))
    .map((e) => ({
      ...e,
      reason: years.some((y) => y.year === e.year)
        ? "retirementYear"
        : "outsideProjection",
    }));
}
