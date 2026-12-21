/**
 * Coast FIRE's Simulation search (services/projection/coast-fire.ts) on a scripted pool: a probe
 * passes from one age on, so the search's path is known. Each age runs once, and the found age's
 * figures are that age's own probe.
 */
import "../../../routers/setup-mocks";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import type { MonteCarloInput } from "@/lib/pure/simulation/monte-carlo.types";

/** The scripted probes pass from this age on (the household's plan retires later). */
const PASS_AGE = 48;

const pool = vi.hoisted(() => ({
  calls: [] as {
    age: number;
    maxFailures?: number;
    step?: { age: number; step: number; steps: number };
    result: unknown;
  }[],
}));

vi.mock("@/server/services/simulation/monte-carlo-worker-client", async () => {
  const { calculateMonteCarlo } =
    await import("@/lib/pure/simulation/monte-carlo");
  return {
    runMonteCarloOffThread: async (
      input: MonteCarloInput,
      options: {
        maxFailures?: number;
        step?: { age: number; step: number; steps: number };
      },
    ) => {
      const { engineInput } = input;
      const coastYear = engineInput.profileSwitches?.at(-1)?.year ?? 0;
      const age =
        engineInput.currentAge + coastYear - engineInput.asOfDate.getFullYear();
      const passes = age >= PASS_AGE;
      // A capped probe that fails stops early with null, as the pool's does.
      const result =
        options.maxFailures !== undefined && !passes
          ? null
          : {
              ...calculateMonteCarlo({ ...input, numTrials: 5 }),
              successRate: passes ? 0.95 : 0.5,
            };
      const { maxFailures, step } = options;
      pool.calls.push({ age, maxFailures, step, result });
      return result;
    },
    getMonteCarloProgress: () => null,
    callerLeft: (cause: unknown) => new Error(String(cause)),
  };
});
// The verdict reads the scripted rate alone: the first-year need has its own cases.
vi.mock("@/lib/pure/retirement/coast-fire", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/pure/retirement/coast-fire")
  >()),
  simulatedCoastFirePasses: (run: { successRate: number }, threshold: number) =>
    run.successRate >= threshold,
}));

describe("Coast FIRE's Simulation search", () => {
  beforeAll(async () => {
    const { BASELINE_NOW } = await import("../../../baseline/router-suite");
    vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
    // The router harness's first import transforms most of the app; it runs once here.
    await import("../../../routers/setup");
  }, 120_000);
  afterAll(() => {
    vi.useRealTimers();
  });

  type SearchResult = {
    coastFireAge: number;
    probesRun: number;
    mcResult: unknown;
    stopNowSuccessRate: number;
  };
  type Calls = {
    search: () => Promise<SearchResult>;
    check: (probeAge: number) => Promise<{ mcResult: { successRate: number } }>;
  };

  /** Runs `steps` on one seeded baseline household whose plan retires after PASS_AGE: its
   *  search and its age checks share one database, so a later call can read an earlier run. */
  async function onHousehold(steps: (calls: Calls) => Promise<void>) {
    const { createTestCaller } = await import("../../../routers/setup-app");
    const { HOUSEHOLDS } = await import("../../../baseline/households");
    const { seedHousehold } = await import("../../../baseline/seed");
    const { PROCEDURES, callProcedure } =
      await import("../../../baseline/procedures");
    const household = HOUSEHOLDS.find((h) => h.key === "e2e-b")!;
    const { caller, cleanup } = await createTestCaller();
    try {
      const ids = await seedHousehold(caller, household);
      const procedure = PROCEDURES.find(
        (p) => p.path === "projection.computeCoastFireSimulation",
      )!;
      const input = procedure.input?.({ household, ids }) as object;
      pool.calls = [];
      await steps({
        search: async () =>
          (
            (await callProcedure(caller, procedure, input)) as {
              result: SearchResult;
            }
          ).result,
        check: async (probeAge) =>
          (
            (await callProcedure(
              caller,
              { path: "projection.computeCoastFireProbe", input: () => null },
              { ...input, probeAge },
            )) as { result: { mcResult: { successRate: number } } }
          ).result,
      });
    } finally {
      await cleanup();
    }
  }

  async function search() {
    let result: SearchResult | undefined;
    await onHousehold(async (calls) => {
      result = await calls.search();
    });
    return result!;
  }

  it("runs each age once, and shows the found age's own probe", async () => {
    const result = await search();
    expect(result.coastFireAge).toBe(PASS_AGE);
    const ages = pool.calls.map((call) => call.age);
    expect(new Set(ages).size).toBe(ages.length);
    expect(result.probesRun).toBe(ages.length);
    const found = pool.calls.find((call) => call.age === PASS_AGE);
    expect(result.mcResult).toStrictEqual(found?.result);
    expect(result).not.toHaveProperty("warning");
  }, 120_000);

  it("names each run's age and its step of about how many, for the banner", async () => {
    await search();
    const steps = pool.calls.map((call) => call.step);
    // Today, the year before retiring, then halving the ages between: 7 for this plan.
    expect(steps).toStrictEqual(
      pool.calls.map((call, index) => ({
        age: call.age,
        step: index + 1,
        steps: 7,
      })),
    );
  }, 120_000);

  it("an age check is one step with no search to count", async () => {
    await onHousehold(async ({ check }) => {
      await check(PASS_AGE);
      expect(pool.calls.map((call) => call.step)).toStrictEqual([
        { age: PASS_AGE, step: 1, steps: 1 },
      ]);
    });
  }, 120_000);

  it("caps only the search's middle probes, at the failures a pass allows", async () => {
    const { simulatedCoastFireMaxFailures } =
      await import("@/lib/pure/retirement/coast-fire");
    const { DEFAULT_SIMULATION } = await import("@/lib/constants");
    const { SIMULATION_CONFIDENCE_THRESHOLD } =
      await import("@/lib/config/simulation-bar");
    const result = await search();
    expect(result.coastFireAge).toBe(PASS_AGE);
    // Stopping today and the year before retiring run whole: their figures are shown.
    const [stopNow, stopLate, ...middle] = pool.calls;
    expect([stopNow?.maxFailures, stopLate?.maxFailures]).toStrictEqual([
      undefined,
      undefined,
    ]);
    expect(middle.length).toBeGreaterThan(1);
    // A household that never saved Trials runs the default count.
    const cap = simulatedCoastFireMaxFailures(
      DEFAULT_SIMULATION.numTrials,
      SIMULATION_CONFIDENCE_THRESHOLD,
    );
    expect(middle.every((call) => call.maxFailures === cap)).toBe(true);
  }, 120_000);

  it("an age check reads the search's whole run at that age, and runs none", async () => {
    await onHousehold(async ({ search, check }) => {
      const searched = await search();
      const { age: today, result: searchedToday } = pool.calls[0]!;
      pool.calls = [];
      const atToday = await check(today);
      const atFound = await check(searched.coastFireAge);
      expect(pool.calls).toStrictEqual([]);
      // A cached run comes back through JSON, so compare values, not undefined fields.
      expect(atToday.mcResult).toEqual(searchedToday);
      expect(atFound.mcResult).toEqual(searched.mcResult);
    });
  }, 120_000);

  it("the search reads the run an age check made at today's age", async () => {
    const today = await search().then(() => pool.calls[0]!.age);
    await onHousehold(async ({ search: searchHere, check }) => {
      const atToday = await check(today);
      expect(pool.calls.map((call) => call.age)).toStrictEqual([today]);
      pool.calls = [];
      const searched = await searchHere();
      expect(pool.calls.map((call) => call.age)).not.toContain(today);
      expect(searched.stopNowSuccessRate).toBe(atToday.mcResult.successRate);
    });
  }, 120_000);
});
