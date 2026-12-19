/**
 * The withdrawal reading: year 1's sustainable withdrawal in the Projection, and the median of
 * that same figure over the Simulation's last run. Two figures, each under its own name.
 */
import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import { firstSpendingYear } from "./spending-years";
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import { roundToCents } from "@/lib/utils/math";
import {
  planYear,
  type PlanPerson,
  type PlanYear,
} from "@/lib/utils/plan-year";

type Projected = Pick<
  ProjectionResult,
  "projectionByYear" | "sustainableWithdrawal"
>;

/** What the reading takes from a Simulation run. */
export type WithdrawalRun = {
  distributions: Pick<
    MonteCarloResult["distributions"],
    "sustainableWithdrawalPV"
  >;
};

/** The Simulation's cached run for the plan's input, or why there is none. */
export type WithdrawalPeek = {
  result: WithdrawalRun | null;
  computedAt: string | null;
  notConfigured?: SimulationNotConfigured;
};

/** The Projection at fixed returns with the people it ran on, or why it isn't set up; and the
 *  run's notes (the page's own words). */
export type WithdrawalBaseline = { notes?: readonly string[] } & (
  | { result: Projected; perPersonSettings: readonly PlanPerson[] }
  | { result: null; notConfigured?: ProjectionNotConfigured }
);

/**
 * The sustainable withdrawal in the first year that spends, in that year's dollars and in
 * today's by that row's own price level. Null when no year spends.
 */
export function yearOneWithdrawal(result: Projected) {
  const spends = firstSpendingYear(result.projectionByYear);
  if (!spends) return null;
  const nominal = result.sustainableWithdrawal;
  return { year: spends.year, nominal, today: nominal / spends.priceLevel };
}

/** The median trial's year 1 withdrawal, each trial's in its own today's dollars. */
export const simulatedSpendingOf = (run: WithdrawalRun) =>
  run.distributions.sustainableWithdrawalPV.median;

/** Why year 1 has no figure; the median of it is then missing for the same reason. */
type NoYearOne =
  | { absent: "notConfigured"; why: ProjectionNotConfigured | null }
  | { absent: "noSpendingYear" };

type ProjectionFigure =
  NoYearOne | (PlanYear & { nominal: number; today: number });

type SimulationFigure =
  | { today: number; ranAt: string | null }
  | { absent: "notConfigured"; why: SimulationNotConfigured }
  | { absent: "notRun" };

function projectionFigure(baseline: WithdrawalBaseline): ProjectionFigure {
  if (!baseline.result)
    return { absent: "notConfigured", why: baseline.notConfigured ?? null };
  const yearOne = yearOneWithdrawal(baseline.result);
  if (!yearOne) return { absent: "noSpendingYear" };
  return {
    ...yearOne,
    ...planYear(yearOne.year, baseline.perPersonSettings),
    today: roundToCents(yearOne.today),
  };
}

function simulationFigure(peek: WithdrawalPeek): SimulationFigure {
  if (peek.result)
    return {
      today: roundToCents(simulatedSpendingOf(peek.result)),
      ranAt: peek.computedAt,
    };
  if (peek.notConfigured)
    return { absent: "notConfigured", why: peek.notConfigured };
  return { absent: "notRun" };
}

export function withdrawalReadingOf(
  baseline: WithdrawalBaseline,
  peek: WithdrawalPeek,
) {
  const first = baseline.result?.projectionByYear[0];
  const yearOne = projectionFigure(baseline);
  return {
    topic: "withdrawal" as const,
    asOf:
      first && baseline.result
        ? planYear(first.year, baseline.perPersonSettings)
        : null,
    yearOne,
    // With no year 1 figure there is no median of it either: null, for `yearOne`'s reason.
    simulated: "absent" in yearOne ? null : simulationFigure(peek),
    notes: baseline.notes ?? [],
  };
}

export type WithdrawalReading = ReturnType<typeof withdrawalReadingOf>;
