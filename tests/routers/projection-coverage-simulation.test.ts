/* eslint-disable no-restricted-syntax -- as unknown as casts required for Drizzle ORM test type coercion */
/**
 * Projection router coverage: computeSimulation. The glide path a run takes,
 * the return and volatility shown, saved and typed overrides, a reading's
 * peek of a cached run, and the cases that say why a run can't start.
 */
import "./setup-mocks";
import { mcRuns } from "./projection-coverage-mocks";
import { describe, it, expect, assert } from "vitest";
import { seedSnapshot } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import {
  createTestCaller,
  setRetirementBudget,
  seedAssetClasses,
  seedCorrelations,
  seedGlidePath,
  setProfileGrowth,
  centreSimulationOnRateTable,
  seedCustomGlidePath,
} from "./projection-coverage-helpers";

// ---------------------------------------------------------------------------
// computeSimulation
// ---------------------------------------------------------------------------

describe("projection router — computeSimulation", () => {
  it("returns null result when no retirement data exists", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
      });
      expect(response.result).toBeNull();
    });
  });

  it.each<[string, number | null, number]>([
    // The seeded budget's lines: (2,000 + 600 + 200) × 12.
    ["its Budget Profile's total", null, 33_600],
    ["the amount set", 48_000, 48_000],
  ])(
    "reports the Retirement budget it ran on: %s",
    async (_name, set, want) => {
      await withCaller(createTestCaller, async ({ caller, db }) => {
        seedFullProjectionData(db);
        seedAssetClasses(db);
        seedCorrelations(db);
        seedGlidePath(db);
        if (set !== null) setRetirementBudget(db, set);
        const { simulationInputs } = await caller.projection.computeSimulation({
          numTrials: 100,
          taxMode: "simple",
        });
        expect(simulationInputs!.retirementBudget).toBe(want);
      });
    },
  );

  it("runs the Simulation on the profile's own Custom glide path", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedCustomGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.result!.successRate).toBeGreaterThanOrEqual(0);
      expect(response.result!.successRate).toBeLessThanOrEqual(1);
      expect(response.simulationInputs!.retirementAge).toBe(65);
      expect(
        response.simulationInputs!.assetClasses.map((a) => a.name),
      ).toEqual(["Stocks", "Bonds"]);
      expect(response.simulationInputs!.preset).toBe("custom");
      expect(response.simulationInputs!.presetLabel).toBe("Custom");
      expect(response.simulationInputs!.taxMode).toBe("simple");
    });
  });

  it("uncentred, the run's fixed-return line stays on the table and the mix compounds below its mean (SIM baseline, D5)", async () => {
    // The table holds 5% from 65: the run's fixed-return line grows at it, never at the mix.
    // The mix's own compounding (median) rate sits below its arithmetic mean whenever there's
    // volatility (SP-10). Which median is right is v0.11's (answer key K6, decision F2).
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });
      expect(response.simulationInputs!.centred).toBe(false);
      const retired =
        response.result!.deterministicProjection.projectionByYear.filter(
          (y) => y.age >= 65,
        );
      expect(retired.length).toBeGreaterThan(0);
      for (const y of retired)
        expect(y.returnRate, `${y.year}`).toBeCloseTo(0.05, 6);
      const shown = response.simulationInputs!;
      expect(shown.blendedMedianRate).toBeLessThan(shown.blendedReturn);
    });
  });

  it("the shown return and volatility are what a trial draws at today's age", async () => {
    // At 35 the seeded glide path (30: 80/20, 65: 40/60) holds Stocks
    // 0.8 − 0.4 × 5/35 = 74.286%, Bonds 25.714%. Mean: .74286 × 10% +
    // .25714 × 4% = 8.457%. Volatility (SP-53/55, the trials' covariance):
    // log variances ln(1 + .0324/1.21) = .026425 and ln(1 + .0036/1.0816) =
    // .0033229; the pair's covariance 1.1 × 1.04 × (e^(−.2 × .0093705) − 1)
    // = −.0021420; variance .55184 × .0324 + .066122 × .0036 + 2 × .74286 ×
    // .25714 × −.0021420 = .017299, so 13.153%. Not Σ w·σ at the next
    // waypoint (.4 × 18% + .6 × 6% = 10.8%). Both are above inflation; the screen adds the plan's
    // 3%: 1.08457 × 1.03 − 1 = 11.711%, and 1.03 × 13.153% = 13.548%.
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      });
      const shown = response.simulationInputs!;
      expect(shown.currentAge).toBe(35);
      expect(shown.currentAllocation[1]).toBeCloseTo(0.742857, 5);
      expect(shown.blendedReturn).toBeCloseTo(1.084571 * 1.03 - 1, 5);
      expect(shown.blendedVol).toBeCloseTo(0.13153 * 1.03, 4);
    });
  });

  it("with Settings' switch on, a typical run compounds at the table; off, at the mix", async () => {
    // The table holds 7% at 35 and 5% from 65. Centred, the shown return is the glide path's
    // mix moved so that its compounding rate is the table's 7% at 35. The line runs on the
    // table either way.
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const run = { numTrials: 100, taxMode: "simple", seed: 42 } as const;
      setProfileGrowth(db, { glidePath: "default" });
      const uncentred = await caller.projection.computeSimulation(run);
      centreSimulationOnRateTable(db);
      const response = await caller.projection.computeSimulation(run);
      const shown = response.simulationInputs!;
      expect(shown.centred).toBe(true);
      expect(shown.blendedMedianRate).toBeCloseTo(0.07, 6);
      for (const result of [response.result!, uncentred.result!]) {
        const retired = result.deterministicProjection.projectionByYear.filter(
          (y) => y.age >= 65,
        );
        for (const y of retired) expect(y.returnRate).toBeCloseTo(0.05, 6);
      }
      expect(uncentred.simulationInputs!.centred).toBe(false);
      expect(uncentred.simulationInputs!.blendedReturn).not.toBeCloseTo(
        shown.blendedReturn,
        3,
      );
    });
  });

  it("runs MC with advanced tax mode", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        taxMode: "advanced",
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.taxMode).toBe("advanced");
    });
  });

  it("Simple tax mode counts retirement money only: a Portfolio brokerage changes nothing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId, snapId } = seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const run = (taxMode: "simple" | "advanced") =>
        caller.projection.computeSimulation({
          numTrials: 100,
          taxMode,
          seed: 42,
        });
      const before = await run("simple");

      // $1M Portfolio brokerage, saving into it every year.
      const [perf] = db
        .insert(schema.performanceAccounts)
        .values({
          institution: "Vanguard",
          accountType: "brokerage",
          accountLabel: "Vanguard Brokerage",
          ownershipType: "individual",
          ownerPersonId: personId,
          parentCategory: "Portfolio",
        })
        .returning()
        .all();
      db.insert(schema.portfolioAccounts)
        .values({
          snapshotId: snapId,
          performanceAccountId: perf!.id,
          amount: "1000000",
          taxType: "afterTax",
          institution: "Vanguard",
          accountType: "brokerage",
          ownerPersonId: personId,
          parentCategory: "Portfolio",
        })
        .run();
      db.insert(schema.contributionAccounts)
        .values({
          accountType: "brokerage",
          taxTreatment: "after_tax",
          employerMatchType: "none",
          isActive: true,
          personId,
          performanceAccountId: perf!.id,
          parentCategory: "Portfolio",
        })
        .run();

      const after = await run("simple");
      expect(after.simulationInputs!.startingBalance).toBe(
        before.simulationInputs!.startingBalance,
      );
      expect(after.simulationInputs!.annualContributions).toBeCloseTo(
        before.simulationInputs!.annualContributions,
        2,
      );
      expect(after.result!.successRate).toBe(before.result!.successRate);
      expect(after.result!.percentileBands).toEqual(
        before.result!.percentileBands,
      );
      // The assumptions panel shows retirement money in Advanced too.
      expect((await run("advanced")).simulationInputs!.startingBalance).toBe(
        before.simulationInputs!.startingBalance,
      );
    });
  });

  it("runs the system glide path a profile is on, by its stored name", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      setProfileGrowth(db, { glidePath: "default" });

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });
      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.preset).toBe("default");
      expect(response.simulationInputs!.presetLabel).toBe("Balanced");
    });
  });

  it("applies UI asset class overrides to MC", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        assetClassOverrides: [{ id: 1, meanReturn: 0.12, stdDev: 0.2 }],
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.hasAssetClassOverrides).toBe(true);
      const stockClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      expect(stockClass?.meanReturn).toBeCloseTo(0.12);
      expect(stockClass?.stdDev).toBeCloseTo(0.2);
    });
  });

  it("rejects invalid asset class override IDs", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedGlidePath(db);

      await expect(
        caller.projection.computeSimulation({
          numTrials: 100,
          assetClassOverrides: [{ id: 9999, meanReturn: 0.12 }],
        }),
      ).rejects.toThrow(/no longer active/);
    });
  });

  it("uses saved overrides from appSettings", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Save asset class overrides to appSettings
      db.insert(schema.appSettings)
        .values({
          key: "mc_asset_class_overrides",
          value: [{ id: 1, meanReturn: 0.11 }] as unknown as string,
        })
        .run();

      // Save inflation overrides
      db.insert(schema.appSettings)
        .values({
          key: "mc_inflation_overrides",
          value: { stdDev: 0.015 } as unknown as string,
        })
        .run();

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.savedOverrides.assetClassOverrides).toHaveLength(1);
      // Saved overrides are applied to the run, not just echoed back.
      const stocks = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      expect(stocks?.meanReturn).toBeCloseTo(0.11);
      expect(response.simulationInputs!.inflationRisk.stdDev).toBeCloseTo(
        0.015,
      );
    });
  });

  it("explicit inflationRisk overrides saved inflation overrides", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Saved inflation override in DB
      db.insert(schema.appSettings)
        .values({
          key: "mc_inflation_overrides",
          value: { stdDev: 0.02 } as unknown as string,
        })
        .run();

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        inflationRisk: { stdDev: 0.008 },
      });

      expect(response.result).not.toBeNull();
      // The explicit inflationRisk should take priority
      expect(response.simulationInputs!.inflationRisk.stdDev).toBeCloseTo(
        0.008,
      );
    });
  });

  it("MC with expense overrides (accumulation + decumulation)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      setRetirementBudget(db, 40000);

      const response = await caller.projection.computeSimulation({
        selection: {
          accumulationBudget: { annualExpenses: 50000 },
        },
        numTrials: 100,
        seed: 42,
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.accumulationExpenseOverride).toBe(
        50000,
      );
      expect(response.simulationInputs!.decumulationExpenseOverride).toBe(
        40000,
      );
    });
  });

  it("MC with accumulation and decumulation overrides", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const run = (extra: object) =>
        caller.projection.computeSimulation({
          numTrials: 100,
          seed: 42,
          ...extra,
        });
      const base = await run({});
      const response = await run({
        accumulationOverrides: [
          { year: 2030, contributionRate: 0.2, notes: "Boost savings" },
        ],
        decumulationOverrides: [
          { year: 2060, withdrawalRoutingMode: "waterfall" },
        ],
      });

      expect(response.result).not.toBeNull();
      // Same seed, different plan → the simulated bands move.
      expect(response.result!.percentileBands).not.toEqual(
        base.result!.percentileBands,
      );
    });
  });
});

// ---------------------------------------------------------------------------
// The readings' peek of a cached run (read through getNestEgg)
// ---------------------------------------------------------------------------

describe("projection router — a reading's Simulation peek", () => {
  it("reads the cached run and its run time, never running trials", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      const input = {
        numTrials: 100,
        taxMode: "simple",
        seed: 42,
      } as const;
      const runsBefore = mcRuns.count;
      const empty = await caller.projection.readings.getNestEgg(input);
      expect(empty.run).toEqual({ status: "notRun" });
      expect(mcRuns.count).toBe(runsBefore);

      await caller.projection.computeSimulation(input);
      // What the full query's peek returns (the cache keeps whole seconds).
      const full = await caller.projection.computeSimulation({
        ...input,
        peekOnly: true,
      });
      assert(full.result && "simulationInputs" in full);
      const peek = await caller.projection.readings.getNestEgg(input);
      expect(mcRuns.count).toBe(runsBefore + 1);
      // The run names the glide path it ran on: Moderate, with no profile.
      expect(peek.run).toEqual({
        status: "ran",
        ranAt: full.simulationInputs.computedAt,
        preset: "default",
      });
    });
  });

  it("reads the run on the profile's glide path, whatever preset is stored; a page can't send one", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      db.insert(schema.appSettings)
        .values({
          key: "simulation_preset",
          value: "custom" as unknown as string,
        })
        .run();
      const input = { numTrials: 100, taxMode: "simple", seed: 42 } as const;
      await caller.projection.computeSimulation(input);
      const peek = await caller.projection.readings.getNestEgg(input);
      expect(peek.run).toMatchObject({ status: "ran", preset: "default" });
      await expect(
        caller.projection.computeSimulation({
          ...input,
          ...({ preset: "custom" } as object),
        }),
      ).rejects.toThrow();
    });
  });

  it("peeks at Default when the saved preset is one this version doesn't know", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      db.insert(schema.appSettings)
        .values({
          key: "simulation_preset",
          value: "newer-preset" as unknown as string,
        })
        .run();
      const peek = await caller.projection.readings.getNestEgg({
        numTrials: 100,
      });
      expect(peek.run.status).not.toBe("ran");
    });
  });

  it("rejects what the full query's input rejects", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.projection.readings.getNestEgg({ numTrials: 5 }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
  });
});

// ---------------------------------------------------------------------------
// computeSimulation — edge cases
// ---------------------------------------------------------------------------

describe("projection router — MC edge cases", () => {
  it("every shipped preset can run", async () => {
    await withCaller(createTestCaller, async ({ rawDb }) => {
      const { loadGrowthModel } =
        await import("@/server/services/simulation/growth-model");
      for (const key of ["aggressive", "default", "conservative"] as const)
        expect(
          (await loadGrowthModel(rawDb, null, 65, undefined, key))
            .notConfigured,
          key,
        ).toBeNull();
    });
  });

  it("a profile on a system glide path the database lacks never runs another mix under its name", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      seedCustomGlidePath(db);
      setProfileGrowth(db, { glidePath: "aggressive" });
      const mc = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });
      expect(mc).toMatchObject({ result: null, notConfigured: "no_presets" });
      const comparison = await caller.projection.computeStrategyComparison();
      expect(comparison).toMatchObject({ notConfigured: "no_presets" });
      const analysis = await caller.projection.computeStrategyAnalysis();
      expect(analysis).toMatchObject({
        baseline: null,
        notConfigured: "no_presets",
      });
    });
  });

  it("MC with no glide path (empty custom glide path) says so instead of running", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      // The profile is on Custom with no rows of its own.
      setProfileGrowth(db, { glidePath: "custom" });

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
      });

      expect(response.result).toBeNull();
      expect(response).toMatchObject({ notConfigured: "no_glide_path" });
    });
  });

  it("MC with custom decumulation defaults", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        decumulationDefaults: {
          withdrawalRoutingMode: "waterfall",
        },
      });

      expect(response.result).not.toBeNull();
    });
  });

  it("MC with snapshotId", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { perfAcctId, snapId } = seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // A newer $250k snapshot is the default; snapshotId picks the $100k one.
      seedSnapshot(db, "2025-06-01", [
        {
          performanceAccountId: perfAcctId,
          amount: "250000",
          taxType: "preTax",
        },
      ]);

      const run = (extra: object) =>
        caller.projection.computeSimulation({
          numTrials: 100,
          seed: 42,
          ...extra,
        });
      const latest = await run({});
      const older = await run({ snapshotId: snapId });

      expect(older.result).not.toBeNull();
      expect(older.result!.percentileBands).not.toEqual(
        latest.result!.percentileBands,
      );
    });
  });

  it("UI asset class overrides merge with saved DB overrides", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Saved override for asset class 1
      db.insert(schema.appSettings)
        .values({
          key: "mc_asset_class_overrides",
          value: [{ id: 1, meanReturn: 0.11 }] as unknown as string,
        })
        .run();

      // UI override for asset class 2 (should merge, not replace)
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        assetClassOverrides: [{ id: 2, meanReturn: 0.06 }],
      });

      expect(response.result).not.toBeNull();
      expect(response.simulationInputs!.hasAssetClassOverrides).toBe(true);
      // Both overrides should be active
      const stockClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      const bondClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 2,
      );
      expect(stockClass?.meanReturn).toBeCloseTo(0.11);
      expect(bondClass?.meanReturn).toBeCloseTo(0.06);
    });
  });

  it("UI asset class override replaces same-id saved override", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      // Saved override for asset class 1
      db.insert(schema.appSettings)
        .values({
          key: "mc_asset_class_overrides",
          value: [{ id: 1, meanReturn: 0.11 }] as unknown as string,
        })
        .run();

      // UI override for the SAME asset class 1 (should replace)
      const response = await caller.projection.computeSimulation({
        numTrials: 100,
        seed: 42,
        assetClassOverrides: [{ id: 1, meanReturn: 0.15 }],
      });

      expect(response.result).not.toBeNull();
      const stockClass = response.simulationInputs!.assetClasses.find(
        (ac: { id: number }) => ac.id === 1,
      );
      expect(stockClass?.meanReturn).toBeCloseTo(0.15);
    });
  });
});
