/**
 * The `computeWithdrawalBracketOptimizer` router endpoint: a null result
 * when unseeded, a real result shape with seeded data, auth gating, the
 * router's output against a direct call to the calculator on the same
 * resolved engine input, and one projection run per candidate rate.
 */
import "./setup-mocks";
import { describe, it, expect, vi } from "vitest";
import * as engine from "@/lib/pure/engine";
import {
  createTestCallerFor,
  adminSession,
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { noGrowthRateToday } from "../helpers/db-harness";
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

/** Same shape as projection-coverage.test.ts's seedFullProjectionData —
 *  duplicated locally rather than imported (that helper isn't exported)
 *  to keep this file self-contained, matching the convention of other
 *  single-endpoint router test files in this directory. */
function seedFullProjectionData(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  const { personId, perfAcctId } = seedStandardDataset(db);

  db.insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: "0.05",
      annualInflation: "0.03",
      spendingRaise: "0.025",
      taxMultiplier: "1.0",
      grossUpForTaxes: true,
      withdrawalStrategy: "fixed",
      gkSkipInflationAfterLoss: true,
      enableRothConversions: false,
      enableIrmaaAwareness: false,
      enableAcaAwareness: false,
      householdSize: 2,
      filingStatus: "MFJ",
    })
    .run();
  seedFirstProfileWithRaise(db, null, {
    retirementAge: 65,
    endAge: 90,
    socialSecurityMonthly: "2500",
    ssStartAge: 67,
  });

  db.insert(schema.returnRateTable)
    .values({ age: 35, rateOfReturn: "0.07" })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 65, rateOfReturn: "0.05" })
    .run();

  db.insert(schema.contributionAccounts)
    .values({
      accountType: "401k",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      personId,
      performanceAccountId: perfAcctId,
      parentCategory: "Retirement",
    })
    .run();
}

describe("projection router — computeWithdrawalBracketOptimizer", () => {
  it("no return rate: says to set one, instead of the engine throwing", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);
      noGrowthRateToday(db);
      expect(
        await caller.projection.computeWithdrawalBracketOptimizer({}),
      ).toEqual({ result: null, notConfigured: "no_return_rate", notes: [] });
    } finally {
      cleanup();
    }
  });

  it("returns null result when no retirement data is seeded", async () => {
    const { caller, cleanup } = await createTestCaller(adminSession);
    try {
      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({});
      expect(response).toEqual({ result: null, notes: [] });
    } finally {
      cleanup();
    }
  });

  it("returns a BracketOptimizerResult shape with seeded data", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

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
    } finally {
      cleanup();
    }
  });

  it("returns exactly what a direct call to optimizeRothBracketTarget produces for the same resolved engine input", async () => {
    const { caller, db, rawDb, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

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
    } finally {
      cleanup();
    }
  });

  it("accepts a client decumulation routing override", async () => {
    const { caller, db, cleanup } = await createTestCaller(adminSession);
    try {
      seedFullProjectionData(db);

      const response =
        await caller.projection.computeWithdrawalBracketOptimizer({
          decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
        });
      expect(response.result).not.toBeNull();
    } finally {
      cleanup();
    }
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
      seedFullProjectionData(db);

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
