/**
 * Projection router integration tests.
 *
 * Covers MC user preset CRUD, return-rate table upserts, inflation risk,
 * asset-class overrides, inflation overrides, and a best-effort
 * computeProjection smoke test.
 */
import "./setup-mocks";
import { vi, describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  firstRetirementProfileId,
  seedActiveContributions,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedPerformanceAccount,
  seedStandardDataset,
} from "./setup";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";
import { withCaller } from "../helpers/with-caller";
import {
  loadHouseholdAssumptions,
  withAssetClassChanges,
} from "@/server/services/simulation/household-assumptions";

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
  retirement: retirementRouter,
});

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

// ---------------------------------------------------------------------------
// updateAssetClassOverrides
// ---------------------------------------------------------------------------

describe("projection router — updateAssetClassOverrides", () => {
  it("persists overrides to appSettings and returns count", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      const result = await c.projection.updateAssetClassOverrides([
        { id: 1, meanReturn: 0.08, stdDev: 0.16 },
        { id: 2, meanReturn: 0.04, stdDev: 0.05 },
      ]);
      expect(result.updated).toBe(true);
      expect(result.count).toBe(2);
    });
  });

  it("null clears every change; an empty list changes nothing", async () => {
    await withCaller(createTestCaller, async ({ caller: c, rawDb }) => {
      await c.projection.updateAssetClassOverrides([
        { id: 1, meanReturn: 0.08 },
      ]);
      expect((await c.projection.updateAssetClassOverrides([])).count).toBe(1);
      expect((await c.projection.updateAssetClassOverrides(null)).count).toBe(
        0,
      );
      const saved = await loadHouseholdAssumptions(rawDb);
      expect(saved.savedAssetOverrides).toEqual([]);
    });
  });

  it("two tabs' saves both stay, and a class keeps the figure not sent", async () => {
    await withCaller(createTestCaller, async ({ caller: c, rawDb }) => {
      await c.projection.updateAssetClassOverrides([
        { id: 1, meanReturn: 0.07, stdDev: 0.15 },
      ]);
      await Promise.all([
        c.projection.updateAssetClassOverrides([{ id: 2, stdDev: 0.2 }]),
        c.projection.updateAssetClassOverrides([
          { id: 1, compoundedReturn: 0.06 },
        ]),
      ]);
      const saved = await loadHouseholdAssumptions(rawDb);
      expect(
        [...saved.savedAssetOverrides].sort((a, b) => a.id - b.id),
      ).toEqual([
        { id: 1, compoundedReturn: 0.06, stdDev: 0.15 },
        { id: 2, stdDev: 0.2 },
      ]);
    });
  });

  it("a new volatility keeps the saved average return", () => {
    expect(
      withAssetClassChanges(
        [{ id: 1, meanReturn: 0.1 }],
        [{ id: 1, stdDev: 0.17 }],
      ),
    ).toEqual([{ id: 1, meanReturn: 0.1, stdDev: 0.17 }]);
  });

  it("allows partial overrides (only meanReturn or only stdDev)", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      const result = await c.projection.updateAssetClassOverrides([
        { id: 3, meanReturn: 0.06 },
        { id: 4, stdDev: 0.12 },
      ]);
      expect(result.updated).toBe(true);
      expect(result.count).toBe(2);
    });
  });
});

// ---------------------------------------------------------------------------
// updateInflationOverrides
// ---------------------------------------------------------------------------

describe("projection router — updateInflationOverrides", () => {
  it("persists inflation overrides to appSettings", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      const result = await c.projection.updateInflationOverrides({
        stdDev: 0.012,
      });
      expect(result.updated).toBe(true);
    });
  });

  it("upserts — second call replaces first without error", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      await c.projection.updateInflationOverrides({ stdDev: 0.01 });
      const result = await c.projection.updateInflationOverrides({
        stdDev: 0.015,
      });
      expect(result.updated).toBe(true);
    });
  });

  it("clears overrides when called with no fields", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      await c.projection.updateInflationOverrides({ stdDev: 0.01 });
      // Empty object → isEmpty = true → deletes the row
      const result = await c.projection.updateInflationOverrides({});
      expect(result.updated).toBe(true);
    });
  });

  it("a mean is no longer an input — trials center on the plan's own rates", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      await expect(
        c.projection.updateInflationOverrides({
          // @ts-expect-error — the mean was removed in v0.9.5
          meanRate: 0.025,
        }),
      ).resolves.toEqual({ updated: true });
    });
  });

  it("accepts stdDev-only override", async () => {
    await withCaller(createTestCaller, async ({ caller: c }) => {
      const result = await c.projection.updateInflationOverrides({
        stdDev: 0.01,
      });
      expect(result.updated).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// computeProjection — smoke test with seeded data
// ---------------------------------------------------------------------------

describe("projection router — computeProjection", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    caller = ctx.caller;
    db = ctx.db;
    cleanup = ctx.cleanup;
  });

  afterAll(() => cleanup());

  /**
   * Seeds the minimal data required for buildEnginePayload to return a non-null
   * payload: a primary person with retirement settings and a return-rate entry.
   * Adds a job, portfolio snapshot, and contribution account for richer coverage.
   */
  function seedProjectionData() {
    const { personId, jobId, perfAcctId } = seedStandardDataset(db);

    // Retirement settings (required by buildEnginePayload)
    db.insert(schema.retirementSettings)
      .values({
        personId,
        annualInflation: "0.03",
        spendingRaise: "0.025",
        taxMultiplier: "1.0",
        withdrawalStrategy: "fixed",
        gkSkipInflationAfterLoss: true,
        enableRothConversions: false,
        enableIrmaaAwareness: false,
        filingStatus: "MFJ",
      })
      .run();
    seedFirstProfileWithRaise(db, null, {
      retirementAge: 65,
      endAge: 90,
      socialSecurityPia: "2500",
      ssStartAge: 67,
    });

    // Contribution account linked to the person's job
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

    return { personId, jobId, perfAcctId };
  }

  it("the metadata query returns result: null (no engine run)", async () => {
    seedProjectionData();
    const response = await caller.projection.getProjectionMetadata({});
    expect(response.result).toBeNull();
  });

  it("the settings carry the profile's filing status, and none on Auto with none saved", async () => {
    const filingStatus = async () => {
      const metadata = await caller.projection.getProjectionMetadata({});
      if (!("settings" in metadata)) throw new Error("no metadata");
      return metadata.settings.filingStatus;
    };
    expect(await filingStatus()).toBe("MFJ");

    db.update(schema.retirementSettings).set({ filingStatus: null }).run();
    expect(await filingStatus()).toBeNull();
    db.update(schema.retirementSettings).set({ filingStatus: "MFJ" }).run();
  });

  it("returns null result when no retirement settings exist (empty DB)", async () => {
    await withCaller(createTestCaller, async ({ caller: emptyCtx }) => {
      const response = await emptyCtx.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      // No person → buildEnginePayload returns null → result is null
      expect(response.result).toBeNull();
    });
  });

  it("runs the engine on the seeded household", async () => {
    const response = await caller.projection.computeProjection({
      accumulationOverrides: [],
      decumulationOverrides: [],
    });
    if (!("settings" in response)) throw new Error("no metadata");
    expect(response.result).not.toBeNull();
    expect(response.combinedSalary).toBe(120000);
    expect(response.people).toHaveLength(1);
    expect(response.primaryPersonId).toBe(response.people![0]!.id);
    expect(response.annualExpenses).toBeGreaterThan(0);
    expect(response.accumulationExpenseOverride).toBeNull();
    expect(response.result!.projectionByYear.length).toBeGreaterThan(0);
  });

  it("states the working years' typed amount, which is what they spend", async () => {
    const response = await caller.projection.computeProjection({
      selection: { accumulationBudget: { annualExpenses: 50_000 } },
      accumulationOverrides: [],
      decumulationOverrides: [],
    });
    if (!("settings" in response)) throw new Error("no metadata");
    expect(response.accumulationExpenseOverride).toBe(50_000);
    expect(response.annualExpenses).toBe(50_000);
  });

  it("the response carries each lump sum that picks no single account, as data", async () => {
    // One lump sum names an account no part carries; one names no account
    // (it lands in the first part) and is not reported.
    const year = new Date().getFullYear() + 40;
    const response = await caller.projection.computeProjection({
      accumulationOverrides: [],
      decumulationOverrides: [
        {
          year,
          lumpSums: [
            {
              amount: 5_000,
              targetAccount: "401k",
              taxType: "traditional",
              targetAccountName: "Closed 401k",
              label: "Old plan rollover",
            },
            { amount: 1_000, targetAccount: "401k" },
          ],
        },
      ],
    });
    expect(response.result!.unresolvedLumpSums).toEqual([
      {
        year,
        category: "401k",
        taxType: "preTax",
        parentCategory: "Retirement",
        amount: 5_000,
        reason: "nameMatchesNone",
        targetAccountName: "Closed 401k",
        label: "Old plan rollover",
      },
    ]);
    const none = await caller.projection.computeProjection({
      accumulationOverrides: [],
      decumulationOverrides: [],
    });
    expect(none.result!.unresolvedLumpSums).toEqual([]);
  });

  it("a lump sum into an IRA is Retirement money whatever it says, sent or saved; a brokerage one is as it says", async () => {
    const year = new Date().getFullYear() + 40;
    const lumpSum = (
      targetAccount: "ira" | "brokerage",
      targetParentCategory: "Retirement" | "Portfolio",
    ) => ({
      // Whole, as a save stores it.
      amount: 50_000,
      targetAccount,
      targetParentCategory,
      taxType: "traditional" as const,
      targetOwnerName: "",
      targetPerformanceAccountId: null,
    });
    const yearWith = async (sent: Record<string, unknown>) => {
      const { result } = await caller.projection.computeProjection(sent);
      const row = result!.projectionByYear.find((r) => r.year === year)!;
      const { config, retirementBalance } = row;
      return { lumpSums: config.lumpSums, retirementBalance };
    };
    const decumulationOverrides = [
      {
        year,
        lumpSums: [
          lumpSum("ira", "Portfolio"),
          lumpSum("brokerage", "Portfolio"),
        ],
      },
    ];
    const asRetirement = await yearWith({
      accumulationOverrides: [],
      decumulationOverrides: [
        {
          year,
          lumpSums: [
            lumpSum("ira", "Retirement"),
            lumpSum("brokerage", "Portfolio"),
          ],
        },
      ],
    });
    expect(
      await yearWith({ accumulationOverrides: [], decumulationOverrides }),
    ).toEqual(asRetirement);

    const { projectionOverrides } = caller.retirement;
    const set = {
      overrideType: "decumulation" as const,
      profileId: firstRetirementProfileId(db),
    };
    await projectionOverrides.save({
      ...set,
      overrides: decumulationOverrides,
    });
    expect(await yearWith({})).toEqual(asRetirement);
    await projectionOverrides.clear(set);
  });

  it("a lump sum saved by name alone keeps its account when that account gets a label", async () => {
    const personId = db.select().from(schema.people).get()!.id;
    const rows = () => db.update(schema.portfolioAccounts);
    const accounts = () => db.update(schema.performanceAccounts);
    rows().set({ ownerPersonId: personId }).run();
    const run = async (targetAccountName?: string) =>
      (await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: targetAccountName
          ? [
              {
                year: new Date().getFullYear() + 40,
                lumpSums: [
                  {
                    amount: 5_000,
                    targetAccount: "401k",
                    taxType: "traditional",
                    targetAccountName,
                    targetPerformanceAccountId: null,
                  },
                ],
              },
            ]
          : [],
      }))!.result!;
    const { name } = (
      await run()
    ).projectionByYear[0]!.individualAccountBalances.find(
      (a) => a.category === "401k" && a.taxType === "preTax" && a.ownerPersonId,
    )!;
    const before = await run(name);
    expect(before.unresolvedLumpSums).toEqual([]);

    accounts().set({ label: "Rollover" }).run();
    const after = await run(name);
    expect(after.unresolvedLumpSums).toEqual([]);
    expect(after.projectionByYear).toEqual(before.projectionByYear);

    accounts().set({ label: null }).run();
    rows().set({ ownerPersonId: null }).run();
  });

  it("omitted Changes by year = the saved rows; an explicit list replaces them", async () => {
    const endOf = async (input: Record<string, unknown>) =>
      (
        await caller.projection.computeProjection(input)
      ).result!.projectionByYear.at(-1)!.retirementBalance;
    // A 0% Changes by year row moves the result only when the 401k saves.
    const activeKey = eq(schema.appSettings.key, SK_ACTIVE_CONTRIB_PROFILE_ID);
    const priorActive = db
      .select()
      .from(schema.appSettings)
      .where(activeKey)
      .get();
    seedActiveContributions(db, "20");
    const before = await endOf({});
    const year = new Date().getFullYear() + 2;
    const saved = [{ year, contributionRate: 0 }];
    const set = {
      overrideType: "accumulation" as const,
      profileId: firstRetirementProfileId(db),
    };
    await caller.retirement.projectionOverrides.save({
      ...set,
      overrides: saved,
    });
    try {
      const omitted = await endOf({});
      expect(omitted).not.toBeCloseTo(before, 0);
      expect(omitted).toBeCloseTo(
        await endOf({ accumulationOverrides: saved }),
        2,
      );
      expect(await endOf({ accumulationOverrides: [] })).toBeCloseTo(before, 2);
    } finally {
      await caller.retirement.projectionOverrides.save({
        ...set,
        overrides: [],
      });
      db.delete(schema.appSettings).where(activeKey).run();
      if (priorActive) db.insert(schema.appSettings).values(priorActive).run();
    }
  });

  it("echoes the saved unspent-RMD account (the Retirement settings picker reads it)", async () => {
    const brokerage = seedPerformanceAccount(db, {
      accountLabel: "Echo brokerage",
      accountType: "brokerage",
      parentCategory: "Retirement",
    });
    db.update(schema.retirementSettings)
      .set({ rmdExcessTargetPerformanceAccountId: brokerage })
      .run();
    try {
      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      if (!("settings" in response)) throw new Error("no metadata");
      expect(response.settings?.rmdExcessTargetPerformanceAccountId).toBe(
        brokerage,
      );
    } finally {
      db.update(schema.retirementSettings)
        .set({ rmdExcessTargetPerformanceAccountId: null })
        .run();
    }
  });

  it("a saved unspent-RMD account that's no longer a Retirement brokerage falls back with a warning", async () => {
    const moved = seedPerformanceAccount(db, {
      accountLabel: "Moved brokerage",
      accountType: "brokerage",
      parentCategory: "Portfolio",
    });
    db.update(schema.retirementSettings)
      .set({ rmdExcessTargetPerformanceAccountId: moved })
      .run();
    try {
      const response = await caller.projection.computeProjection({
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      expect(
        response.result!.warnings.filter((w) =>
          w.includes("no longer a Retirement brokerage"),
        ),
      ).toHaveLength(1);
    } finally {
      db.update(schema.retirementSettings)
        .set({ rmdExcessTargetPerformanceAccountId: null })
        .run();
    }
  });

  it("the contribution rate counts retirement contributions only", async () => {
    const rate = async (contributionProfileId: number) => {
      const r = await caller.projection.computeProjection({
        selection: { contribution: contributionProfileId },
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      return r.result!.projectionByYear.find((y) => y.phase === "accumulation")!
        .config.contributionRate;
    };
    // Contributions count through the active Contribution Profile.
    const person = db.select().from(schema.people).get()!;
    const job = db.select().from(schema.jobs).get()!;
    const retirement401k = db.select().from(schema.contributionAccounts).get()!;
    // A percent-of-salary contribution is measured against its job's pay.
    db.update(schema.contributionAccounts)
      .set({ jobId: job.id })
      .where(eq(schema.contributionAccounts.id, retirement401k.id))
      .run();
    const portfolioPerf = seedPerformanceAccount(db, {
      accountLabel: "Long-term brokerage",
      accountType: "brokerage",
      parentCategory: "Portfolio",
    });
    const portfolioBrokerage = db
      .insert(schema.contributionAccounts)
      .values({
        accountType: "brokerage",
        taxTreatment: "after_tax",
        employerMatchType: "none",
        isActive: true,
        personId: person.id,
        jobId: job.id,
        performanceAccountId: portfolioPerf,
        parentCategory: "Portfolio",
      })
      .returning()
      .get();
    const profile = (withPortfolio: boolean, retirementPct = "10") =>
      seedContributionProfile(db, {
        name: `${withPortfolio ? "With Portfolio savings" : "Retirement only"} ${retirementPct}%`,
        contributionActiveFields: {
          contributionAccounts: {
            [String(retirement401k.id)]: {
              contributionMethod: "percent_of_salary",
              contributionValue: retirementPct,
            },
            ...(withPortfolio
              ? {
                  [String(portfolioBrokerage.id)]: {
                    contributionMethod: "fixed_monthly",
                    contributionValue: "1000",
                  },
                }
              : {}),
          },
          deductions: {},
        },
      });
    const retirementOnly = await rate(profile(false));
    const withPortfolio = await rate(profile(true));
    // 10% of salary either way; the $12,000 a year of Portfolio savings
    // isn't a retirement contribution.
    expect(retirementOnly).toBeCloseTo(0.1, 2);
    expect(withPortfolio).toBeCloseTo(retirementOnly, 6);
    // Saving only into Portfolio money is a 0% retirement rate — not the
    // 25% fallback for missing data (it invented retirement contributions
    // wherever the rate path runs, e.g. Simple tax mode).
    expect(await rate(profile(true, "0"))).toBe(0);
  });
});
