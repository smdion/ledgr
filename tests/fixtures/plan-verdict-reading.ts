/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import {
  planVerdictReadingOf,
  type PlanVerdictRun,
} from "@/lib/pure/retirement/plan-verdict-reading";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";

/** A plan from 2026 at age 60 whose retirement money lasts to 2055, or runs out at `runsOutAt`. */
export function projectionRows(
  runsOutAt?: number,
): Pick<ProjectionResult, "projectionByYear"> {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    phase: "decumulation",
    age: 60 + i,
    year: 2026 + i,
    retirementBalance:
      runsOutAt !== undefined && 60 + i >= runsOutAt ? 0 : 500000,
    afterTaxNeed: 60000,
  }));
  return {
    projectionByYear: rows as unknown as ProjectionResult["projectionByYear"],
  };
}

/** A Simulation run at `successRate`; its failing trials run out at 82 when any fail. */
export function simulationRun(successRate: number): PlanVerdictRun {
  const fails = successRate < 0.95;
  return {
    successRate,
    failureReasonRates: {
      depleted: fails ? 1 - successRate : 0,
      penaltyGap: 0,
      shortfall: 0,
    },
    distributions: {
      failureAge: fails
        ? ({ median: 82 } as PlanVerdictRun["distributions"]["failureAge"])
        : null,
    },
  };
}

/** The plan verdict reading of a Projection (lasting, or running out at an age) and a run. */
export function planVerdictReadingFor(
  runsOutAt: number | undefined,
  successRate: number | undefined,
  notes: readonly string[] = [],
) {
  return planVerdictReadingOf(
    {
      notes,
      result: projectionRows(runsOutAt),
      perPersonSettings: [
        { name: "Alex", birthYear: 1966 },
        { name: "Sam", birthYear: 1969 },
      ],
    },
    {
      result: successRate === undefined ? null : simulationRun(successRate),
      computedAt: successRate === undefined ? null : "2026-01-01T00:00:00Z",
    },
  );
}
