/**
 * Projection router coverage tests: computeProjection, its cache and its
 * edge cases.
 * Supplements projection.test.ts without duplicating its tests.
 * The Simulation, the strategies, the stress test and Coast FIRE are in the
 * `projection-coverage-*.test.ts` parts. Their shared mocks are in
 * `projection-coverage-mocks.ts`, and their caller and seeds in
 * `projection-coverage-helpers.ts`.
 */
import "./setup-mocks";
import "./projection-coverage-mocks";
import { vi, describe, it, expect, afterEach, type MockInstance } from "vitest";
import {
  seedPerformanceAccount,
  seedSnapshot,
  seedContributionProfile,
  seedActiveContributions,
  seedJob,
  seedFirstProfileWithRaise,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { eq } from "drizzle-orm";
import { noGrowthRateToday } from "../helpers/db-harness";
import { seedFullProjectionData } from "../helpers/projection-seed";
import { withCaller } from "../helpers/with-caller";
import * as engine from "@/lib/pure/engine";
import {
  createTestCaller,
  PERSON_VALUES,
  setRetirementBudget,
  type Caller,
} from "./projection-coverage-helpers";

type ProjectionInput = Parameters<Caller["projection"]["computeProjection"]>[0];
const NO_OVERRIDES = { accumulationOverrides: [], decumulationOverrides: [] };

/** Year rows of a deterministic projection; fails if it didn't run. */
async function projectionRows(
  caller: Caller,
  input: Partial<ProjectionInput> = {},
) {
  const response = await caller.projection.computeProjection({
    ...NO_OVERRIDES,
    ...input,
  });
  expect(response.result).not.toBeNull();
  return response.result!.projectionByYear;
}

/** Year-end balances of a deterministic projection. */
async function balances(caller: Caller, input: Partial<ProjectionInput> = {}) {
  return (await projectionRows(caller, input)).map((y) => y.allAccountsBalance);
}

/** The resolved decumulation config the engine used in `year`. */
function decumulationConfig(
  rows: Awaited<ReturnType<typeof projectionRows>>,
  year: number,
) {
  const row = rows.find((r) => r.year === year)!;
  expect(row.phase).toBe("decumulation");
  return row.config as {
    withdrawalRate: number;
    withdrawalRoutingMode: string;
  };
}

// ---------------------------------------------------------------------------
// computeProjection — persistent projection cache
// ---------------------------------------------------------------------------

describe("projection router — computeProjection cache", () => {
  let spy: MockInstance<typeof engine.calculateProjection> | null = null;
  const engineRuns = () => (spy = vi.spyOn(engine, "calculateProjection"));
  afterEach(() => {
    spy?.mockRestore();
    spy = null;
  });

  it("a second identical call is served from cache (same result, one cache row)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const input = { accumulationOverrides: [], decumulationOverrides: [] };
      const runs = engineRuns();

      const first = await caller.projection.computeProjection(input);
      const runsAfterFirst = runs.mock.calls.length;
      const second = await caller.projection.computeProjection(input);

      expect(second.result).toEqual(first.result);
      // The hit ran no projection at all.
      expect(runsAfterFirst).toBeGreaterThan(0);
      expect(runs).toHaveBeenCalledTimes(runsAfterFirst);
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(1);
    });
  });

  it("a changed input misses the cache and computes fresh (different hash rows)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      await caller.projection.computeProjection({
        selection: { accumulationBudget: { annualExpenses: 50000 } },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });

      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(2);
    });
  });

  it("the metadata query does not read or write the cache", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      const response = await caller.projection.getProjectionMetadata({});

      expect(response.result).toBeNull();
      const rows = db.select().from(schema.projectionCache).all();
      expect(rows).toHaveLength(0);
    });
  });

  it("the metadata query is computeProjection's response with no result", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const full = await caller.projection.computeProjection({});
      const meta = await caller.projection.getProjectionMetadata({});
      expect(full.result).not.toBeNull();
      expect(meta).toEqual({ ...full, result: null });
    });
  });

  it("forceRefresh bypasses an existing cache hit and recomputes", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const input = { accumulationOverrides: [], decumulationOverrides: [] };
      const runs = engineRuns();

      await caller.projection.computeProjection(input);
      const before = db.select().from(schema.projectionCache).all();
      expect(before).toHaveLength(1);
      const runsBefore = runs.mock.calls.length;
      expect(runsBefore).toBeGreaterThan(0);

      await caller.projection.computeProjection({
        ...input,
        forceRefresh: true,
      });

      const after = db.select().from(schema.projectionCache).all();
      expect(after).toHaveLength(1);
      // The refresh ran the projection again.
      expect(runs).toHaveBeenCalledTimes(runsBefore * 2);
    });
  });
});

describe("projection router — computeProjection edge cases (continued)", () => {
  it("no return rate at or below the current age: a typed state, not a throw", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      // Only the age-65 breakpoint is left, past the household's age.
      db.delete(schema.returnRateTable)
        .where(eq(schema.returnRateTable.age, 35))
        .run();
      expect(await caller.projection.computeProjection({})).toEqual({
        result: null,
        notConfigured: "no_return_rate",
      });
      expect(await caller.projection.computeCoastFire({})).toEqual({
        result: null,
        notConfigured: "no_return_rate",
        notes: [],
      });
    });
  });

  it("no Retirement budget: asks for one, not a plan that spends $0", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      const missing = { result: null, notConfigured: "no_retirement_budget" };
      const run = () => caller.projection.computeProjection({});
      expect(await run()).not.toHaveProperty("notConfigured");

      // Lines that add up to $0, then no lines, then no Budget profile.
      db.update(schema.budgetItems)
        .set({ amounts: [0] })
        .run();
      expect(await run()).toEqual(missing);
      db.delete(schema.budgetItems).run();
      expect(await run()).toEqual(missing);
      db.delete(schema.budgetProfiles).run();
      expect(await run()).toEqual(missing);
      expect(await caller.projection.computeStrategyAnalysis({})).toMatchObject(
        {
          baseline: null,
          notConfigured: "no_retirement_budget",
        },
      );
      // The page where the amount is typed still gets its settings.
      const meta = await caller.projection.getProjectionMetadata({});
      expect(meta).toHaveProperty("settings");

      // A typed amount is the household's answer, $0 included.
      for (const amount of [42_000, 0]) {
        setRetirementBudget(db, amount);
        expect((await run()).result).not.toBeNull();
      }
    });
  });

  it("no return rate: a metadata read still gets settings and budgets", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      noGrowthRateToday(db);
      const meta = await caller.projection.getProjectionMetadata({});
      expect(meta).not.toHaveProperty("notConfigured");
      expect(meta).toHaveProperty("settings");
    });
  });

  it("no return rate: the strategy comparison says to set one", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      noGrowthRateToday(db);
      expect(await caller.projection.computeStrategyComparison()).toEqual({
        strategies: [],
        activeStrategy: null,
        notConfigured: "no_return_rate",
      });
    });
  });

  it("client decumulation defaults set the routing mode, not the rate", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      const rows = await projectionRows(caller, {
        decumulationDefaults: { withdrawalRoutingMode: "waterfall" },
      });

      // The client's routing mode wins over the household setting; the
      // withdrawal rate is always the profile's FI rate (the default 4%).
      const retired = rows.filter((r) => r.phase === "decumulation");
      expect(retired.length).toBeGreaterThan(0);
      for (const r of retired) {
        expect(decumulationConfig(rows, r.year)).toMatchObject({
          withdrawalRate: 0.04,
          withdrawalRoutingMode: "waterfall",
        });
      }
    });
  });

  it("includes router warnings for zero portfolio", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      // Seed person + retirement settings but no portfolio snapshot
      const personId = db
        .insert(schema.people)
        .values({
          name: "Test Person",
          dateOfBirth: "1990-01-01",
          isPrimaryUser: true,
        })
        .returning({ id: schema.people.id })
        .get().id;

      seedJob(db, personId, {
        employerName: "TestCo",
        startDate: "2020-01-01",
        annualSalary: "120000",
      });

      db.insert(schema.retirementSettings)
        .values({
          personId,
          returnAfterRetirement: "0.05",
          annualInflation: "0.03",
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
      seedFirstProfileWithRaise(db, "0", PERSON_VALUES);
      setRetirementBudget(db, 40_000);

      db.insert(schema.returnRateTable)
        .values({ age: 35, rateOfReturn: "0.07" })
        .run();

      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });

      // Should have warnings about zero portfolio and no contribution accounts
      expect(response.result).not.toBeNull();
      expect(response.result!.warnings.length).toBeGreaterThan(0);
    });
  });

  it("an accumulation contribution rate caps savings from its year on", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);
      seedActiveContributions(db, "20");

      const base = await projectionRows(caller);
      const capped = await projectionRows(caller, {
        accumulationOverrides: [
          {
            year: 2030,
            contributionRate: 0.15,
            routingMode: "waterfall",
            notes: "Cap savings",
          },
        ],
      });

      // The 401k saves 20% of pay; contributionRate is the retirement-savings
      // ceiling, so 15% from 2030 saves less, and leaves earlier years alone.
      const at = (rows: typeof base, year: number) =>
        rows.find((r) => r.year === year)!.allAccountsBalance;
      expect(at(capped, 2029)).toBe(at(base, 2029));
      expect(at(capped, 2030)).toBeLessThan(at(base, 2030));
    });
  });

  it("applies decumulation overrides", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      const rows = await projectionRows(caller, {
        decumulationOverrides: [
          {
            year: 2060,
            withdrawalRoutingMode: "waterfall",
            notes: "Switch routing",
          },
        ],
      });

      // Sticky-forward from 2060; the year before keeps the household's
      // default (bracket filling).
      const mode = (year: number) =>
        decumulationConfig(rows, year).withdrawalRoutingMode;
      expect(mode(2059)).not.toBe("waterfall");
      expect(mode(2060)).toBe("waterfall");
      expect(mode(2070)).toBe("waterfall");
    });
  });

  it("exercises budget expense override paths", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      const base = await balances(caller);
      setRetirementBudget(db, 40000);
      const response = await caller.projection.computeProjection({
        selection: {
          accumulationBudget: { annualExpenses: 50000 },
        },
        ...NO_OVERRIDES,
      });

      expect(response.result).not.toBeNull();
      expect(
        response.result!.projectionByYear.map((y) => y.allAccountsBalance),
      ).not.toEqual(base);
    });
  });

  it("uses snapshotId parameter", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { perfAcctId, snapId } = seedFullProjectionData(db);

      // A newer, richer snapshot becomes the default...
      seedSnapshot(db, "2025-06-01", [
        {
          performanceAccountId: perfAcctId,
          amount: "200000",
          taxType: "preTax",
        },
      ]);

      const latest = await balances(caller);
      // ...and snapshotId picks the original $100k one instead.
      const older = await balances(caller, { snapshotId: snapId });

      expect(older[0]!).toBeLessThan(latest[0]!);
    });
  });
});

// ---------------------------------------------------------------------------
// computeProjection — additional edge cases for coverage
// ---------------------------------------------------------------------------

describe("projection router — computeProjection edge cases", () => {
  it("handles multiple people in the household", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      // Person 1 (primary)
      const person1Id = db
        .insert(schema.people)
        .values({
          name: "Person 1",
          dateOfBirth: "1990-01-01",
          isPrimaryUser: true,
        })
        .returning({ id: schema.people.id })
        .get().id;

      // Person 2
      const person2Id = db
        .insert(schema.people)
        .values({ name: "Person 2", dateOfBirth: "1992-06-15" })
        .returning({ id: schema.people.id })
        .get().id;

      // Jobs for both
      seedJob(db, person1Id, {
        employerName: "Company A",
        startDate: "2020-01-01",
        annualSalary: "100000",
      });
      seedJob(db, person2Id, {
        employerName: "Company B",
        startDate: "2020-01-01",
        annualSalary: "80000",
      });

      // Budget profile
      db.insert(schema.budgetProfiles)
        .values({
          name: "Main Budget",
          isActive: true,
          columnLabels: ["Standard"],
        })
        .run();

      // Retirement settings for person 1
      db.insert(schema.retirementSettings)
        .values({
          personId: person1Id,
          returnAfterRetirement: "0.05",
          annualInflation: "0.03",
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
      seedFirstProfileWithRaise(db, "0", PERSON_VALUES);
      setRetirementBudget(db, 40_000);

      db.insert(schema.returnRateTable)
        .values({ age: 35, rateOfReturn: "0.07" })
        .run();

      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      expect(response).toHaveProperty("people");
      expect(response.people!.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("handles roth contribution account", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId } = seedFullProjectionData(db);

      // Add a Roth contribution account
      const rothPerfAcctId = seedPerformanceAccount(db, {
        accountLabel: "Roth 401k",
        institution: "Vanguard",
        accountType: "401k",
        parentCategory: "Retirement",
      });

      seedSnapshot(db, "2025-02-01", [
        {
          performanceAccountId: rothPerfAcctId,
          amount: "50000",
          taxType: "taxFree",
          institution: "Vanguard",
          accountType: "401k",
        },
      ]);

      const rothContribAcct = db
        .insert(schema.contributionAccounts)
        .values({
          accountType: "401k",
          taxTreatment: "tax_free",
          employerMatchType: "none",
          isActive: true,
          personId,
          performanceAccountId: rothPerfAcctId,
          parentCategory: "Retirement",
        })
        .returning({ id: schema.contributionAccounts.id })
        .get();

      const profileId = seedContributionProfile(db, {
        name: "Roth Test Profile",
        contributionActiveFields: {
          contributionAccounts: {
            [String(rothContribAcct.id)]: {
              contributionValue: "0.05",
              contributionMethod: "percent_of_salary",
            },
          },
        },
      });

      const response = await caller.projection.computeProjection({
        selection: { contribution: profileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      expect(response.result).not.toBeNull();
      expect(response.contributionSpecs!.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("names an HSA spec's stored coverage in its tax type", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId } = seedFullProjectionData(db);
      const hsaPerformanceAccountId = seedPerformanceAccount(db, {
        accountLabel: "HSA",
        institution: "Example HSA Bank",
        accountType: "hsa",
        parentCategory: "Retirement",
      });
      const hsaAccount = db
        .insert(schema.contributionAccounts)
        .values({
          accountType: "hsa",
          taxTreatment: "hsa",
          employerMatchType: "none",
          hsaCoverageType: "family",
          isActive: true,
          personId,
          performanceAccountId: hsaPerformanceAccountId,
          parentCategory: "Retirement",
        })
        .returning({ id: schema.contributionAccounts.id })
        .get();
      const profileId = seedContributionProfile(db, {
        name: "HSA Profile",
        contributionActiveFields: {
          contributionAccounts: {
            [String(hsaAccount.id)]: {
              contributionValue: "100",
              contributionMethod: "fixed_monthly",
            },
          },
        },
      });

      const response = await caller.projection.computeProjection({
        selection: { contribution: profileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      const hsa = response.contributionSpecs!.find((s) => s.category === "hsa");
      expect(hsa?.taxTypeText).toBe("HSA · Family");
      const others = response.contributionSpecs!.filter(
        (s) => s.category !== "hsa",
      );
      expect(others.every((s) => !s.taxTypeText.includes("·"))).toBe(true);
    });
  });

  it("adds the Family limit to an HSA row the cap sizes at Family though it isn't", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId } = seedFullProjectionData(db);
      const hsaPerformanceAccountId = seedPerformanceAccount(db, {
        accountLabel: "HSA",
        institution: "Example HSA Bank",
        accountType: "hsa",
        parentCategory: "Retirement",
      });
      // One person, married filing jointly: a Self Only row, a Family row, one with no coverage.
      const ids = (["self_only", "family", null] as const).map(
        (hsaCoverageType) =>
          db
            .insert(schema.contributionAccounts)
            .values({
              accountType: "hsa",
              taxTreatment: "hsa",
              employerMatchType: "none",
              hsaCoverageType,
              isActive: true,
              personId,
              performanceAccountId: hsaPerformanceAccountId,
              parentCategory: "Retirement",
            })
            .returning({ id: schema.contributionAccounts.id })
            .get().id,
      );
      const profileId = seedContributionProfile(db, {
        name: "HSA Profile",
        contributionActiveFields: {
          contributionAccounts: Object.fromEntries(
            ids.map((id) => [
              String(id),
              { contributionValue: "50", contributionMethod: "fixed_monthly" },
            ]),
          ),
        },
      });

      const response = await caller.projection.computeProjection({
        selection: { contribution: profileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      const texts = response
        .contributionSpecs!.filter((s) => s.category === "hsa")
        .map((s) => s.taxTypeText)
        .sort();
      expect(texts).toEqual([
        "HSA (Family limit)",
        "HSA · Family",
        "HSA · Self Only (Family limit)",
      ]);
    });
  });

  it("exercises the returnRateSummary computation", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedFullProjectionData(db);

      // Add more return rate entries for richer coverage
      db.insert(schema.returnRateTable)
        .values({ age: 40, rateOfReturn: "0.065" })
        .run();
      db.insert(schema.returnRateTable)
        .values({ age: 50, rateOfReturn: "0.06" })
        .run();
      db.insert(schema.returnRateTable)
        .values({ age: 70, rateOfReturn: "0.04" })
        .run();

      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");

      const summary = response.returnRateSummary;
      expect(summary!.retirementRate).toBeCloseTo(0.05);
      // The glide from 7% (35) to 5% (65) averages in between.
      expect(summary!.avgAccumulation).toBeLessThan(0.07);
      expect(summary!.avgAccumulation).toBeGreaterThan(0.05);
      expect(summary!.schedule.length).toBeGreaterThan(0);
    });
  });
});
