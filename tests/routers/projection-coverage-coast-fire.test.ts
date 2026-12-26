/**
 * Projection router coverage: Coast FIRE. computeCoastFire, the Simulation's
 * search (computeCoastFireSimulation) and its cache, and the Custom Age probe
 * (computeCoastFireProbe).
 */
import "./setup-mocks";
import { mcRuns, cannedSimulation } from "./projection-coverage-mocks";
import { describe, it, expect } from "vitest";
import { seedAppSetting } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { eq } from "drizzle-orm";
import { clearSimulationPresets } from "../helpers/db-harness";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import {
  createTestCaller,
  seedAssetClasses,
  seedCorrelations,
  seedGlidePath,
  seedDefaultMcPreset,
} from "./projection-coverage-helpers";

// ---------------------------------------------------------------------------
// computeCoastFire
// ---------------------------------------------------------------------------

describe("projection router — computeCoastFire", () => {
  it("returns null result when no retirement data is seeded", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeCoastFire({});
      expect(response).toEqual({ result: null, notes: [] });
    });
  });

  it("returns coast FIRE result object with seeded data", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);

      const response = await caller.projection.computeCoastFire({});
      const r = response.result!;
      expect(r).not.toBeNull();
      // Earliest age contributions can stop: between today (35, the
      // engine's current age) and the retirement age (65) for this fixture.
      expect(r.coastFireAge).toBeGreaterThanOrEqual(35);
      expect(r.coastFireAge).toBeLessThan(65);
      expect(r.projectedExpensesAtRetirementToday).toBeGreaterThan(0);
    });
  });

  it("notes an unreadable saved snapshot pick in the reading, input sent or not", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const note =
        "The saved Portfolio Snapshot can't be read, so the latest snapshot is used.";
      const unnoted = await caller.projection.readings.getCoastFire();
      expect(unnoted.notes).not.toContain(note);

      seedAppSetting(db, "retirement_snapshot_id", "not an id");
      // No input is the chat's call; an input with no snapshot is the pages'.
      for (const input of [undefined, {}]) {
        const reading = await caller.projection.readings.getCoastFire(input);
        expect(reading.notes).toContain(note);
      }
    });
  });

  it("notes an unreadable saved snapshot pick in the plan verdict reading too", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const note =
        "The saved Portfolio Snapshot can't be read, so the latest snapshot is used.";
      expect((await caller.projection.readings.getPlanVerdict()).notes).toEqual(
        [],
      );

      seedAppSetting(db, "retirement_snapshot_id", "not an id");
      for (const input of [undefined, {}]) {
        const reading = await caller.projection.readings.getPlanVerdict(input);
        expect(reading.notes).toContain(note);
      }
    });
  });

  it("accepts a client decumulation routing override", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);

      const response = await caller.projection.computeCoastFire({
        decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
      });
      expect(response.result).not.toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// computeCoastFireSimulation
// ---------------------------------------------------------------------------
// computeCoastFireSimulation fetches `mc_preset_glide_paths` via raw SQL
// (coast-fire.ts). This call site was missed by the original F5 fix
// (commit 53c9fa5) because it uses a generic type parameter —
// `ctx.db.execute<{...}>(...)` — which the grep used to find F5's other
// call sites (`\.execute\(`) doesn't match (the `(` comes after the `<...>`
// closes). Found via this test file during T14 work and fixed in a
// follow-up commit by switching to compat.ts's queryRaw(), same as F5.

describe("projection router — computeCoastFireSimulation", () => {
  it("says there are no simulation presets instead of unreachable", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toEqual({
        result: null,
        computedAt: null,
        notConfigured: "no_presets",
      });
    });
  });

  it("refuses a glide path whose active classes don't add up to 100%", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      // Bonds (class 2) holds part of every age's mix.
      db.update(schema.assetClassParams)
        .set({ isActive: false })
        .where(eq(schema.assetClassParams.id, 2))
        .run();
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toMatchObject({ notConfigured: "glide_path_mismatch" });
    });
  });

  it("refuses stored correlations that contradict each other", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);
      // A correlation above 1: no two returns can have it.
      db.update(schema.assetClassCorrelations)
        .set({ correlation: "1.5" })
        .run();
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toMatchObject({ notConfigured: "correlations_not_psd" });
    });
  });

  it("the probe says why too", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      const response = await caller.projection.computeCoastFireProbe({
        probeAge: 40,
      });
      expect(response).toMatchObject({
        result: null,
        notConfigured: "no_presets",
      });
    });
  });

  it("says there are no asset classes when the Default preset has none", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      clearSimulationPresets(db);
      seedDefaultMcPreset(db);
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toMatchObject({ notConfigured: "no_asset_classes" });
    });
  });

  it("returns a null result when no data is seeded", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response).toEqual({ result: null, computedAt: null });
    });
  });

  it("returns a result with seeded data on Moderate", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeCoastFireSimulation({});
      expect(response.result).not.toBeNull();
      expect(typeof response.result?.successRate).toBe("number");
      expect(response.result?.retired).toBe(false);

      // Past the plan's retirement age the result says the household is retired.
      db.update(schema.retirementProfilePeople)
        .set({ retirementAge: 25 })
        .run();
      const retired = await caller.projection.computeCoastFireSimulation({
        forceRefresh: true,
      });
      expect(retired.result?.retired).toBe(true);
      expect(retired.result?.probesRun).toBe(1);
    });
  });

  it("accepts decumulationDefaults override input without a schema-validation error", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeCoastFireSimulation({
        decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
      });
      expect(response.result).not.toBeNull();
      expect(typeof response.result?.successRate).toBe("number");
    });
  });
});

// ---------------------------------------------------------------------------
// computeCoastFireProbe (Coast FIRE "Custom Age" picker)
// ---------------------------------------------------------------------------

describe("projection router — computeCoastFireProbe", () => {
  it("returns a null result when no data is seeded", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response = await caller.projection.computeCoastFireProbe({
        probeAge: 40,
      });
      expect(response).toEqual({ result: null, computedAt: null });
    });
  });

  it("returns a CoastFireProbeResult (not a CoastFireSimulationResult) for an in-range age", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const response = await caller.projection.computeCoastFireProbe({
        probeAge: 40,
      });
      expect(response.result).not.toBeNull();
      expect(response.result?.probeAge).toBe(40);
      expect(typeof response.result?.successRate).toBe("number");
      expect(typeof response.result?.passes).toBe("boolean");
      // Deliberately NOT a CoastFireSimulationResult shape -- see coast-fire-probe.ts's
      // docblock (status: "found" can't represent a failing probe).
      expect(response.result).not.toHaveProperty("status");
      expect(response.result).not.toHaveProperty("coastFireAge");
      expect(response.result).not.toHaveProperty("warning");
      expect(response.result).not.toHaveProperty("stopNowSuccessRate");
    });
  });

  it("rejects an out-of-range probeAge (>= retirementAge) with BAD_REQUEST", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db); // retirementAge: 65
      seedAssetClasses(db);
      seedCorrelations(db);
      seedDefaultMcPreset(db);

      await expect(
        caller.projection.computeCoastFireProbe({ probeAge: 65 }),
      ).rejects.toThrow();
      await expect(
        caller.projection.computeCoastFireProbe({ probeAge: 200 }),
      ).rejects.toThrow();
    });
  });

  it("rejects an unauthenticated caller", async () => {
    const { caller, cleanup } = await createTestCaller({
      user: null as never,
      expires: "",
    } as never);
    try {
      await expect(
        caller.projection.computeCoastFireProbe({ probeAge: 40 }),
      ).rejects.toThrow();
    } finally {
      cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// computeCoastFireSimulation — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeCoastFireSimulation cache", () => {
  cannedSimulation();

  // A search keeps its answer and each age it ran whole; a second call adds no row.
  it("a second identical call is served from cache (same result, no new cache row)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const first = await caller.projection.computeCoastFireSimulation({});
      const runsAfterFirst = mcRuns.count;
      const rowsAfterFirst = db.select().from(schema.projectionCache).all();
      const second = await caller.projection.computeCoastFireSimulation({});

      expect(second.result).toEqual(first.result);
      expect(runsAfterFirst).toBeGreaterThan(0);
      expect(mcRuns.count).toBe(runsAfterFirst);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(rowsAfterFirst.length);
    });
  });

  it("forceRefresh bypasses an existing cache hit and re-searches", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const runsAtStart = mcRuns.count;
      await caller.projection.computeCoastFireSimulation({});
      const before = db.select().from(schema.projectionCache).all();
      expect(before.length).toBeGreaterThan(0);
      const runsBefore = mcRuns.count;
      expect(runsBefore).toBeGreaterThan(runsAtStart);

      await caller.projection.computeCoastFireSimulation({
        forceRefresh: true,
      });

      const after = db.select().from(schema.projectionCache).all();
      expect(after.map((row) => row.inputHash).sort()).toEqual(
        before.map((row) => row.inputHash).sort(),
      );
      // The refresh ran the whole search again, age by age.
      expect(mcRuns.count - runsBefore).toBe(runsBefore - runsAtStart);
    });
  });

  it("peekOnly returns a null result and never runs the search on a miss", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const runsBefore = mcRuns.count;
      const response = await caller.projection.computeCoastFireSimulation({
        peekOnly: true,
      });

      expect(response.result).toBeNull();
      expect(response.computedAt).toBeNull();
      expect(mcRuns.count).toBe(runsBefore);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(0);
    });
  });

  it("peekOnly returns the cached result without re-searching on a hit", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedAssetClasses(db);
      seedCorrelations(db);
      seedGlidePath(db);

      const real = await caller.projection.computeCoastFireSimulation({});
      const runsAfterReal = mcRuns.count;
      const rowsAfterReal = db.select().from(schema.projectionCache).all();
      const peeked = await caller.projection.computeCoastFireSimulation({
        peekOnly: true,
      });

      expect(peeked.result).toEqual(real.result);
      expect(peeked.computedAt).not.toBeNull();
      expect(mcRuns.count).toBe(runsAfterReal);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(rowsAfterReal.length);
    });
  });
});
