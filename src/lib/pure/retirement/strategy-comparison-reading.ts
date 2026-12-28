/**
 * The strategy comparison reading: the Retirement page's Withdrawal Strategy Comparison table,
 * one row per strategy, from the comparison the page last ran. Its money is in today's dollars,
 * summed as the table's Today's $ toggle sums it (strategySummary).
 */
import type { WithdrawalStrategyType } from "@/lib/config/withdrawal-strategies";
import type { SimulationPresetKey } from "@/lib/constants";
import type { RunState } from "@/lib/pure/readings/reading-state";
import { viewDeflator, type PlanPrices } from "@/lib/pure/simulation/dollars";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import {
  planYear,
  type PlanPerson,
  type PlanYear,
} from "@/lib/utils/plan-year";
import type { PlanFailureReason } from "./plan-outcome";
import { strategySummary } from "./strategy-summary";

type StrategyRun = {
  strategy: WithdrawalStrategyType;
  shortLabel: string;
  failureYear: number | null;
  failureReason: PlanFailureReason | null;
  successRate: number | null;
  budgetStabilityRate: number | null;
  yearByYear: Parameters<typeof strategySummary>[0];
};

export type StrategyComparisonRow = {
  strategy: WithdrawalStrategyType;
  label: string;
  active: boolean;
  /** The first year the strategy falls short at fixed returns, and why; null when it never
   *  does. */
  fallsShort: { when: PlanYear; reason: PlanFailureReason } | null;
  /** Null when the Simulation isn't set up. */
  successRate: number | null;
  stabilityRate: number | null;
  /** The table's money columns, in today's dollars. */
  today: ReturnType<typeof strategySummary>;
};

export type StrategyComparisonReading = {
  topic: "strategyComparison";
  when: null;
  sentence: null;
  /** The setup notes the table shows. */
  notes: string[];
  /** When the reading was read (ISO), and the run its Success and Stability come from. */
  readAt: string;
  run: RunState;
} & (
  | {
      leads: "none";
      verdict:
        | { kind: "notSetUp"; why: ProjectionNotConfigured | null }
        | { kind: "notRun" };
    }
  | {
      leads: "baseline";
      verdict: { kind: "run" };
      rows: StrategyComparisonRow[];
      /** Why the Success and Stability columns are empty, or null. */
      simulationNotConfigured: SimulationNotConfigured | null;
    }
);

/** The cached comparison as the reading's service finds it: not set up, not run, or run. */
export type CachedComparison =
  | { kind: "notSetUp"; why: ProjectionNotConfigured | null }
  | { kind: "notRun" }
  | {
      kind: "ran";
      /** When the page's comparison was cached (ISO). */
      ranAt: string;
      comparison: {
        strategies: readonly StrategyRun[];
        activeStrategy: WithdrawalStrategyType;
        notConfigured: SimulationNotConfigured | null;
        notes: string[];
        planStart: PlanPrices["planStart"];
        presetKey: SimulationPresetKey;
      };
      annualInflation: PlanPrices["annualInflation"];
      people: readonly PlanPerson[];
    };

/** The plan judge's year and reason, which it always sets together. */
function fallsShortOf(
  s: StrategyRun,
  people: readonly PlanPerson[],
): StrategyComparisonRow["fallsShort"] {
  if (s.failureYear === null) return null;
  if (s.failureReason === null)
    throw new Error(
      `${s.strategy} falls short in ${s.failureYear} with no reason`,
    );
  return { when: planYear(s.failureYear, people), reason: s.failureReason };
}

/** `readAt` is the request's instant (ISO). */
export function strategyComparisonReadingOf(
  cached: CachedComparison,
  readAt: string,
): StrategyComparisonReading {
  const base = {
    topic: "strategyComparison",
    when: null,
    sentence: null,
    readAt,
  } as const;
  if (cached.kind !== "ran")
    return {
      ...base,
      leads: "none",
      verdict: cached,
      notes: [],
      run: { status: cached.kind },
    };
  const { comparison, people } = cached;
  const run: RunState = comparison.notConfigured
    ? { status: "notSetUp" }
    : { status: "ran", ranAt: cached.ranAt, preset: comparison.presetKey };
  const deflate = viewDeflator("real", {
    planStart: comparison.planStart,
    annualInflation: cached.annualInflation,
  });
  return {
    ...base,
    leads: "baseline",
    verdict: { kind: "run" },
    run,
    notes: comparison.notes,
    simulationNotConfigured: comparison.notConfigured,
    rows: comparison.strategies.map((s) => ({
      strategy: s.strategy,
      label: s.shortLabel,
      active: s.strategy === comparison.activeStrategy,
      fallsShort: fallsShortOf(s, people),
      successRate: s.successRate,
      stabilityRate: s.budgetStabilityRate,
      today: strategySummary(s.yearByYear, deflate),
    })),
  };
}
