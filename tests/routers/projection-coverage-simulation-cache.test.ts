/**
 * Projection router coverage: the Simulation's cache, and the saved Trials
 * and Tax Mode every Simulation runs with (the page's run, Coast FIRE, an age
 * check and the strategy comparison).
 */
import "./setup-mocks";
import {
  mcRuns,
  fewTrialsForCacheTests,
  cannedSimulation,
} from "./projection-coverage-mocks";
import { describe, it, expect } from "vitest";
import { createViewerSessionWithPermissions } from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import { DEFAULT_SIMULATION } from "@/lib/constants";
import { defaultDecumulationConfig } from "@/lib/config/account-types";
import {
  createTestCaller,
  seedAssetClasses,
  seedCorrelations,
  seedGlidePath,
} from "./projection-coverage-helpers";

// ---------------------------------------------------------------------------
// computeSimulation — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeSimulation cache", () => {
  fewTrialsForCacheTests();

  it("a second identical unseeded call reuses the same minted seed and result", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const first = await caller.projection.computeSimulation(input);
      const second = await caller.projection.computeSimulation(input);

      expect(second.simulationInputs!.seed).toBe(first.simulationInputs!.seed);
      expect(second.result).toEqual(first.result);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    });
  });

  it("an explicit seed is honored on a miss and reproducible on a hit", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100, seed: 777 };

      const first = await caller.projection.computeSimulation(input);
      const second = await caller.projection.computeSimulation(input);

      expect(first.simulationInputs!.seed).toBe(777);
      expect(second.simulationInputs!.seed).toBe(777);
      expect(second.result).toEqual(first.result);
    });
  });

  it("forceRefresh mints a new seed and writes a fresh row", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const first = await caller.projection.computeSimulation(input);
      const refreshed = await caller.projection.computeSimulation({
        ...input,
        forceRefresh: true,
      });

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
      expect(refreshed.simulationInputs!.seed).not.toBe(
        first.simulationInputs!.seed,
      );
    });
  });

  it("peekOnly returns a null result and never writes a cache row on a miss", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        peekOnly: true,
      });

      expect(response.result).toBeNull();
      expect(response.simulationInputs!.seed).toBeNull();
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(0);
    });
  });

  it("peekOnly returns the cached result without recomputing on a hit", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const real = await caller.projection.computeSimulation(input);
      const peeked = await caller.projection.computeSimulation({
        ...input,
        peekOnly: true,
      });

      expect(peeked.result).toEqual(real.result);
      expect(peeked.simulationInputs!.seed).toBe(real.simulationInputs!.seed);
      expect(peeked.simulationInputs!.computedAt).not.toBeNull();
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    });
  });

  /**
   * Regression test: forceRefresh + peekOnly together used to silently
   * discard the real cached result. forceRefresh forced the cache read to
   * null unconditionally, so a peekOnly request that ALSO happened to set
   * forceRefresh fell into the "no cache, peekOnly" branch and returned an
   * empty peek — even though a real cached run existed and peekOnly's own
   * contract is "report what's cached, never compute." peekOnly must win:
   * it always reads the real cache, regardless of forceRefresh.
   */
  it("the dashboard's peek finds the Retirement page's default run, with and without saved Changes by year", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      // Both build from usePlanEngineInput; the page adds the default
      // simulation's settings, the dashboard sends none of them.
      const plan = {
        decumulationDefaults: {
          withdrawalTaxPreference:
            defaultDecumulationConfig().withdrawalTaxPreference,
        },
      };
      const page = {
        ...plan,
        numTrials: DEFAULT_SIMULATION.numTrials,
        taxMode: DEFAULT_SIMULATION.taxMode,
      };
      const dashboardPeek = () =>
        caller.projection.computeSimulation({
          ...plan,
          peekOnly: true,
        });

      const run = await caller.projection.computeSimulation(page);
      expect((await dashboardPeek()).result).toEqual(run.result);

      // Saved Changes by year: the page leaves them out until edited (the
      // server applies the saved rows) — the peek still hits, and it
      // reflects them.
      const year = new Date().getFullYear() + 2;
      await caller.retirement.projectionOverrides.save({
        overrideType: "accumulation",
        overrides: [{ year, contributionRate: 0 }],
      });
      const withSaved = await caller.projection.computeSimulation(page);
      expect(withSaved.result).not.toEqual(run.result);
      expect((await dashboardPeek()).result).toEqual(withSaved.result);
    });
  });

  it("peekOnly still returns the cached result even when forceRefresh is also set", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = { numTrials: 100 };

      const real = await caller.projection.computeSimulation(input);
      const peeked = await caller.projection.computeSimulation({
        ...input,
        peekOnly: true,
        forceRefresh: true,
      });

      expect(peeked.result).toEqual(real.result);
      expect(peeked.simulationInputs!.seed).toBe(real.simulationInputs!.seed);
      // Still exactly one row — peekOnly+forceRefresh together must not
      // trigger a fresh computation/write.
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    });
  });
});

describe("projection router — the saved Trials and Tax Mode feed every Simulation", () => {
  cannedSimulation();
  function seedSimulation(db: BetterSQLite3Database<typeof sqliteSchema>) {
    seedFullProjectionData(db);
    seedAssetClasses(db);
    seedCorrelations(db);
    seedGlidePath(db);
    mcRuns.trialCounts = [];
  }
  const runsFrom = (index: number) => [
    ...new Set(mcRuns.trialCounts.slice(index)),
  ];

  it("never saved: the page's run, Coast FIRE and an age check all run 500 trials on Advanced", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedSimulation(db);
      const run = await caller.projection.computeSimulation({});
      expect(run.simulationInputs?.taxMode).toBe("advanced");
      await caller.projection.computeCoastFireSimulation({});
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(runsFrom(0)).toEqual([500]);
    });
  });

  it("two saves merge, and every Simulation and the reading follow them", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedSimulation(db);
      await caller.projection.updateSimulationRunSettings({ numTrials: 1000 });
      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });
      const run = await caller.projection.computeSimulation({});
      expect(run.simulationInputs?.taxMode).toBe("simple");
      expect(run.result?.numTrials).toBeDefined();
      const verdict = await caller.projection.readings.getPlanVerdict({});
      expect(verdict.run.status).toBe("ran");
      await caller.projection.computeCoastFireSimulation({});
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(runsFrom(0)).toEqual([1000]);
    });
  });

  it("Coast FIRE's search runs again at a new trial count, and reads its cache at the same one", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedSimulation(db);
      await caller.projection.computeCoastFireSimulation({});
      const runsAt500 = mcRuns.count;
      await caller.projection.computeCoastFireSimulation({});
      expect(mcRuns.count).toBe(runsAt500);
      const before = mcRuns.trialCounts.length;
      await caller.projection.updateSimulationRunSettings({ numTrials: 2500 });
      const again = await caller.projection.computeCoastFireSimulation({});
      expect(again.result).not.toBeNull();
      expect(runsFrom(before)).toEqual([2500]);
    });
  });

  it("Coast FIRE in Simple runs retirement money as one tax-free pot, as the page's run does", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedSimulation(db);
      const filingStatus = () =>
        (mcRuns.engineInputs.at(-1) as Record<string, unknown>).filingStatus;
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(filingStatus()).toBeDefined();
      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });
      // Simple's pot pays no table-based tax: it files no return.
      await caller.projection.computeCoastFireProbe({ probeAge: 50 });
      expect(filingStatus()).toBeUndefined();
      await caller.projection.computeSimulation({});
      expect(filingStatus()).toBeUndefined();
    });
  });

  it("the strategy comparison keeps its 200 trials and follows the saved Tax Mode", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedSimulation(db);
      const comparisonFilings = () =>
        mcRuns.engineInputs
          .filter((_, i) => mcRuns.trialCounts[i] === 200)
          .map((e) => (e as Record<string, unknown>).filingStatus);
      mcRuns.engineInputs = [];
      await caller.projection.computeStrategyComparison();
      expect(runsFrom(0)).toEqual([200]);
      expect(comparisonFilings().length).toBeGreaterThan(0);
      expect(comparisonFilings().every((f) => f !== undefined)).toBe(true);

      await caller.projection.updateSimulationRunSettings({
        taxMode: "simple",
      });
      mcRuns.trialCounts = [];
      mcRuns.engineInputs = [];
      await caller.projection.computeStrategyComparison();
      expect(runsFrom(0)).toEqual([200]);
      expect(comparisonFilings().length).toBeGreaterThan(0);
      expect(comparisonFilings().every((f) => f === undefined)).toBe(true);
    });
  });

  it("only someone with the scenario permission saves them, as the Simulation's other settings", async () => {
    const viewer = await createTestCaller(
      createViewerSessionWithPermissions([]),
    );
    const editor = await createTestCaller(
      createViewerSessionWithPermissions(["scenario"]),
    );
    try {
      await expect(
        viewer.caller.projection.updateSimulationRunSettings({
          numTrials: 1000,
        }),
      ).rejects.toThrow(/permission/i);
      await expect(
        editor.caller.projection.updateSimulationRunSettings({
          numTrials: 1000,
        }),
      ).resolves.toMatchObject({ numTrials: 1000 });
      await expect(
        editor.caller.projection.updateSimulationRunSettings({
          numTrials: 750,
        } as never),
      ).rejects.toThrow();
    } finally {
      viewer.cleanup();
      editor.cleanup();
    }
  });
});
