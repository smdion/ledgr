/**
 * The Simulation's dollar outcomes in the dollars a view shows. Today's dollars come from the
 * Simulation itself (each trial deflated by its own inflation before the percentiles), never a
 * simulated figure deflated at the plan's fixed rate. Nominal is the engine's own output.
 */
import type {
  DistributionSummary,
  MonteCarloPercentileBand,
  MonteCarloResult,
} from "@/lib/pure/simulation/monte-carlo.types";
import type { DollarBasis } from "@/lib/config/enum-values";
import type { PlanStart } from "@/lib/pure/household/household-timeline";

export function simulationDollars(
  result: Pick<
    MonteCarloResult,
    "percentileBands" | "distributions" | "medianEndBalance" | "worstCase"
  > & { today: MonteCarloResult["today"] },
  mode: DollarBasis,
): {
  percentileBands: MonteCarloPercentileBand[];
  terminalBalance: DistributionSummary;
  medianEndBalance: number;
  p5EndBalance: number;
} {
  return mode === "real"
    ? result.today
    : {
        percentileBands: result.percentileBands,
        terminalBalance: result.distributions.terminalBalance,
        medianEndBalance: result.medianEndBalance,
        p5EndBalance: result.worstCase.p5EndBalance,
      };
}

/** A year's price index against `baseYear`: 1 at or before it. */
type Deflator = {
  readonly baseYear: number;
  readonly indexOf: (year: number) => number;
};

/** The plan's flat inflation rate, compounded from `baseYear`. */
export function flatDeflator(
  baseYear: number,
  annualInflation: number,
): Deflator {
  return {
    baseYear,
    indexOf: (year) =>
      year > baseYear ? Math.pow(1 + annualInflation, year - baseYear) : 1,
  };
}

/** A figure of `year` in the dollars a view shows. A balance measured at the year's end says
 *  `"end"`; a flow, or a balance shown as part of a flow's sum, is in its year's prices. */
export type Deflate = (value: number, year: number, at?: "end") => number;

/** Years from the plan's start to a figure's date: the one rule every Today's $ figure reads.
 *  A year's flows have the prices the engine runs that year at; its closing balance is the
 *  share of year 0 still ahead further on. Nothing is earlier than today. */
export function yearsToFigure(
  start: PlanStart,
  year: number,
  at?: "end",
): number {
  const ahead = at === "end" ? start.yearShareLeft : 0;
  return Math.max(0, year - start.year + ahead);
}

/** What a plan's Today's $ read: where it starts, and its flat inflation rate. */
export type PlanPrices = {
  planStart: PlanStart;
  annualInflation: string | number;
};

/** The prices on a figure's date, where today's are 1. Today's $ divides a figure by them; a target
 *  set in today's dollars is multiplied by them to meet that figure. */
export function pricesAt(plan: PlanPrices, year: number, at?: "end"): number {
  return Math.pow(
    1 + Number(plan.annualInflation),
    yearsToFigure(plan.planStart, year, at),
  );
}

/** Today's $ at the plan's flat rate; with no plan, figures stay as they are. */
export function runDeflator(plan: PlanPrices | null | undefined): Deflate {
  if (!plan) return (value) => value;
  return (value, year, at) => value / pricesAt(plan, year, at);
}

/** The dollars a view's Dollars toggle shows: Today's $, or each year's own. */
export function viewDeflator(
  mode: DollarBasis,
  plan: PlanPrices | null | undefined,
): Deflate {
  return runDeflator(mode === "real" ? plan : null);
}
