/**
 * The `computeWithdrawalBracketOptimizer` router endpoint: a null result
 * when unseeded, a real result shape with seeded data, auth gating, the
 * router's output against a direct call to the calculator on the same
 * resolved engine input, and one projection run per candidate rate.
 */
import "./setup-mocks";
import { describe, it, expect, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import * as engine from "@/lib/pure/engine";
import { createTestCallerFor, adminSession } from "./setup";
import { noGrowthChoice } from "../helpers/growth-seed";
import { withCaller } from "../helpers/with-caller";
import {
  seedFullProjectionData,
  type ProjectionHousehold,
} from "../helpers/projection-seed";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { optimizeRothBracketTarget } from "@/lib/pure/retirement/withdrawal-bracket-optimizer";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";
import { decumulationDefaultsInputSchema } from "@/lib/pure/engine/types";
import type {
  AccumulationOverride,
  DecumulationOverride,
} from "@/lib/pure/engine/types";
import { projectionRouter } from "@/server/routers/projection";

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
});

/** A married household with no raise rate stored. */
const MARRIED_NO_RAISE_STORED: ProjectionHousehold = {
  filingStatus: "MFJ",
  householdSize: 2,
  salaryAnnualIncrease: null,
};

describe("projection router — computeWithdrawalBracketOptimizer", () => {
  it("no growth choice: asks for one, instead of the engine throwing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db, MARRIED_NO_RAISE_STORED);
      noGrowthChoice(db);
      expect(
        await caller.projection.computeWithdrawalBracketOptimizer({}),
      ).toEqual({
        result: null,
        ownRateYears: [],
        incomeTops: null,
        notConfigured: "no_growth_choice",
        notes: [],
      });
    });
  });

  it("returns null result when no retirement data is seeded", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({});
      expect(response).toEqual({
        result: null,
        ownRateYears: [],
        incomeTops: null,
        notes: [],
      });
    });
  });

  it("returns a BracketOptimizerResult shape with seeded data", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db, MARRIED_NO_RAISE_STORED);

      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({});
      expect(response.result).not.toBeNull();
      expect(response.result).toHaveProperty("recommendedTarget");
      expect(response.result).toHaveProperty("currentTarget");
      expect(response.result?.candidates.length).toBeGreaterThan(0);
      for (const c of response.result?.candidates ?? []) {
        expect(c).toHaveProperty("target");
        expect(c).toHaveProperty("afterTaxValue");
        expect(c).toHaveProperty("shortfallScore");
        expect(c).toHaveProperty("depleted");
      }
    });
  });

  it("gives each bracket's income top for the plan's own filing status", async () => {
    const top12 = async (household: ProjectionHousehold) => {
      const { caller, db, cleanup } = await createTestCaller(adminSession);
      try {
        seedFullProjectionData(db, household);
        const { incomeTops } =
          await caller.projection.computeWithdrawalBracketOptimizer({});
        return incomeTops!.tops.find((t) => t.rate === 0.12)!.income;
      } finally {
        cleanup();
      }
    };
    const single = await top12({
      ...MARRIED_NO_RAISE_STORED,
      filingStatus: "Single",
    });
    // The 12% bracket and the standard deduction are each twice as wide on a joint return.
    const joint = await top12(MARRIED_NO_RAISE_STORED);
    expect(Math.abs(joint - 2 * single)).toBeLessThanOrEqual(100);
  });

  it("returns exactly what a direct call to optimizeRothBracketTarget produces for the same resolved engine input", async () => {
    await withCaller(createTestCaller, async ({ caller, db, rawDb }) => {
      seedFullProjectionData(db, MARRIED_NO_RAISE_STORED);

      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({});

      // Rebuild the exact engineInput the router itself builds, then call
      // the calculator directly -- confirms the round-trip through
      // fetchRetirementData/buildEnginePayload doesn't change the search's
      // own answer (the router should be a thin pass-through, not doing
      // any of its own transformation on the result).
      const data = await fetchRetirementData(rawDb, {});
      const payload = await buildEnginePayload(rawDb, data, {
        asOf: new Date(),
      });
      if (!payload) throw new Error("expected a payload for seeded data");
      const { settings, distributionTaxRates, baseEngineInput } = payload;
      const engineInput = {
        ...baseEngineInput,
        decumulationDefaults: buildDecumulationDefaults(
          { ...settings, fiRate: payload.fiRate },
          decumulationDefaultsInputSchema.parse(undefined),
          distributionTaxRates,
        ),
        accumulationOverrides: [] as AccumulationOverride[],
        decumulationOverrides: [] as DecumulationOverride[],
      };
      const direct = optimizeRothBracketTarget(engineInput);

      expect(response.result).toEqual(direct);
    });
  });

  it("names the years that keep their own rate beside a recommendation", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db, MARRIED_NO_RAISE_STORED);
      db.update(schema.retirementSettings)
        .set({ enableRothConversions: true, rothBracketTarget: "0.37" })
        .run();
      const { result, ownRateYears } =
        await caller.projection.computeWithdrawalBracketOptimizer({
          decumulationOverrides: [{ year: 2060, rothConversionTarget: 0.35 }],
        });
      expect(result!.recommendedTarget).toBeLessThan(0.35);
      expect(ownRateYears.map((run) => run.from)).toEqual([2060]);
    });
  });

  it("accepts a client decumulation routing override", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db, MARRIED_NO_RAISE_STORED);

      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({
          decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
        });
      expect(response.result).not.toBeNull();
    });
  });

  it("rejects unauthenticated access", async () => {
    const { caller, cleanup } = await createTestCaller({
      user: null as never,
      expires: "",
    } as never);
    try {
      await expect(
        caller.projection.computeWithdrawalBracketOptimizer({}),
      ).rejects.toThrow();
    } finally {
      cleanup();
    }
  });

  it("the full procedure runs the projection once per candidate rate, and no more", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    const runs = vi.spyOn(engine, "calculateProjection");
    try {
      seedFullProjectionData(db, MARRIED_NO_RAISE_STORED);

      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({});

      const candidates = response.result?.candidates.length ?? 0;
      expect(candidates).toBeGreaterThan(0);
      expect(runs).toHaveBeenCalledTimes(candidates);
    } finally {
      runs.mockRestore();
      cleanup();
    }
  });
});
