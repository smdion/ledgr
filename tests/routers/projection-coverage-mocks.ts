/**
 * The mocks every projection-coverage part runs under: the budget-api stub
 * and an in-process Simulation that counts its runs.
 *
 * Import it first in a part, before `./setup` and the routers, so the mocks
 * are in place before any router module loads (as `./setup-mocks` is).
 */
import { vi, beforeEach, afterEach } from "vitest";
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

// The simulation runs in-process with a handful of trials instead of on the
// worker thread at full size. These tests check the routers and the
// projection cache, not the simulation's statistics (pure/simulation/
// monte-carlo* and the worker client have their own tests), and a full-size
// run here cost minutes. The real engine still runs, so results are real;
// `mcRuns` counts runs so cache tests can prove a hit doesn't recompute, and
// keeps each run's engine input for the cases that compare a lever's rates.
const mcRuns = vi.hoisted(() => ({
  count: 0,
  /** Each run's asked-for trial count, before the cap below. */
  trialCounts: [] as number[],
  engineInputs: [] as {
    retirementYear: number;
    returnRates: { label: string; rate: number }[];
    stockShareByAge?: Record<number, number>;
  }[],
  glidePaths: [] as {
    age: number;
    allocations: Record<number, number>;
  }[][],
}));
// Blocks that never read a rate's value (the Simulation cache, the strategy
// comparison) run 5 trials (`fewTrialsForCacheTests`); every other case runs 25.
const mcTrialCap = vi.hoisted(() => ({ value: 25 }));
// Blocks that read no simulated value (`cannedSimulation`) get one stored result per
// test: the first run's, at one trial. A miss still counts as a run.
const mcCanned = vi.hoisted(() => {
  const canned: { on: boolean; result: MonteCarloResult | null } = {
    on: false,
    result: null,
  };
  return canned;
});
vi.mock("@/server/services/simulation/monte-carlo-worker-client", async () => {
  const { calculateMonteCarlo } =
    await import("@/lib/pure/simulation/monte-carlo");
  return {
    runMonteCarloOffThread: async (
      input: Parameters<typeof calculateMonteCarlo>[0],
    ) => {
      mcRuns.count++;
      mcRuns.trialCounts.push(input.numTrials);
      mcRuns.engineInputs.push(input.engineInput);
      mcRuns.glidePaths.push(input.glidePath);
      if (mcCanned.on) {
        mcCanned.result ??= calculateMonteCarlo({ ...input, numTrials: 1 });
        return mcCanned.result;
      }
      return calculateMonteCarlo({
        ...input,
        numTrials: Math.min(input.numTrials, mcTrialCap.value),
      });
    },
    getMonteCarloProgress: () => null,
  };
});
export { mcRuns };

/** For a describe block that never reads a rate's value: its cases run 5
 *  trials, then back to 25. */
export function fewTrialsForCacheTests() {
  beforeEach(() => {
    mcTrialCap.value = 5;
  });
  afterEach(() => {
    mcTrialCap.value = 25;
  });
}

/** For a describe block that reads no simulated value: each simulation
 *  returns one stored result (see `mcCanned`). */
export function cannedSimulation() {
  beforeEach(() => {
    mcCanned.on = true;
    mcCanned.result = null;
  });
  afterEach(() => {
    mcCanned.on = false;
    mcCanned.result = null;
  });
}
