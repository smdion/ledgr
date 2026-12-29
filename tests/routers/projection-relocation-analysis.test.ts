/**
 * projection.computeRelocationAnalysis: what the Relocation page's pickers list. Each side has its
 * Budget Profiles' totals and its contributions and pay under its own Contribution Profile. The
 * move's figures are the FI projection's (projection-relocation.test.ts).
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll, assert } from "vitest";
import {
  createTestCallerFor,
  seedBudgetItem,
  seedBudgetProfile,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSalaryProfile,
  seedStandardDataset,
  viewerSession,
} from "./setup";
import { salaryEntry } from "../helpers/salary-entry";
import { noGrowthRateToday } from "../helpers/db-harness";
import { withCaller } from "../helpers/with-caller";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { projectionRouter } from "@/server/routers/projection";

type Db = BetterSQLite3Database<typeof sqliteSchema>;

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
});
type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];

/** The active Retirement Profile, with the primary person's settings and ages. */
function seedPlan(db: Db, personId: number) {
  db.insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: "0.04",
      annualInflation: "0.03",
      filingStatus: "MFJ",
    })
    .run();
  seedFirstProfileWithRaise(db, null, {
    retirementAge: 65,
    endAge: 95,
    socialSecurityPia: "2500",
    ssStartAge: 67,
  });
}

const seedReturnRate = (db: Db, age: number, rateOfReturn: string) =>
  db.insert(schema.returnRateTable).values({ age, rateOfReturn }).run();

/** One person, a $120,000 job, a $2,800 a month budget and $100,000 saved, with a plan and 7% growth
 *  at every age. */
function seedHousehold(db: Db) {
  const ids = seedStandardDataset(db);
  seedPlan(db, ids.personId);
  seedReturnRate(db, 0, "0.07");
  return ids;
}

/** A 401(k) with no match; a contribution value comes from a Contribution Profile. */
function seedAccount(
  db: Db,
  owner: { personId: number | null; jobId: number | null },
  performanceAccountId: number,
  overrides: Partial<
    typeof sqliteSchema.contributionAccounts.$inferInsert
  > = {},
): number {
  return db
    .insert(schema.contributionAccounts)
    .values({
      ...owner,
      accountType: "401k",
      parentCategory: "Retirement",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      performanceAccountId,
      ...overrides,
    })
    .returning({ id: schema.contributionAccounts.id })
    .get().id;
}

type AccountValue = {
  contributionValue: string;
  contributionMethod:
    "percent_of_salary" | "fixed_per_period" | "fixed_monthly";
  fromBonus?: boolean;
};

/** A Contribution Profile giving each account id its value. */
const seedProfile = (
  db: Db,
  name: string,
  contributionAccounts: Record<number, AccountValue>,
) =>
  seedContributionProfile(db, {
    name,
    contributionActiveFields: { contributionAccounts },
  });

/** Both sides on one Budget Profile. */
const bothOn = (budgetId: number) => ({
  currentProfileId: budgetId,
  currentBudgetColumn: 0,
  relocationProfileId: budgetId,
  relocationBudgetColumn: 0,
});

/** The analysis's two sides; fails the test when it has none. */
async function scenariosOf(
  caller: Caller,
  input: Parameters<Caller["projection"]["computeRelocationAnalysis"]>[0],
) {
  const { scenarios } =
    await caller.projection.computeRelocationAnalysis(input);
  assert(scenarios);
  return scenarios;
}

describe("projection.computeRelocationAnalysis with nothing to compare", () => {
  it("no people, then no retirement settings, then no Budget Profile: no scenarios", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const analysis = () =>
        caller.projection.computeRelocationAnalysis(bothOn(1));
      expect(await analysis()).toEqual({ scenarios: null });
      const personId = await seedPerson(db);
      db.update(schema.people).set({ isPrimaryUser: true }).run();
      expect(await analysis()).toEqual({ scenarios: null });
      seedPlan(db, personId);
      expect(await analysis()).toEqual({ scenarios: null });
    });
  });

  it("a viewer can read it", async () => {
    const asViewer = () => createTestCaller(viewerSession);
    await withCaller(asViewer, async ({ caller }) => {
      expect(
        await caller.projection.computeRelocationAnalysis(bothOn(1)),
      ).toEqual({ scenarios: null });
    });
  });

  it("runs exactly when the projection can: a growth rate at today's age", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const input = bothOn(seedHousehold(db).profileId);
      expect(await scenariosOf(caller, input)).toBeTruthy();
      const none = { scenarios: null, notConfigured: "no_return_rate" };
      noGrowthRateToday(db);
      expect(await caller.projection.computeRelocationAnalysis(input)).toEqual(
        none,
      );
      // A table that starts after today's age: the projection can't run on it, nor can this.
      seedReturnRate(db, 80, "0.05");
      expect(await caller.projection.computeRelocationAnalysis(input)).toEqual(
        none,
      );
    });
  });
});

describe("projection.computeRelocationAnalysis", () => {
  let caller: Caller;
  let db: Db;
  let cleanup: () => void;
  let ids: ReturnType<typeof seedHousehold>;
  /** Saves 10% of salary, 15%, and nothing. */
  let saves10: number;
  let saves15: number;
  let account: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    ({ caller, db, cleanup } = ctx);
    ids = seedHousehold(db);
    account = seedAccount(db, ids, ids.perfAcctId);
    const percent = (contributionValue: string) => ({
      [account]: {
        contributionValue,
        contributionMethod: "percent_of_salary" as const,
      },
    });
    saves10 = seedProfile(db, "Saves 10%", percent("10"));
    saves15 = seedProfile(db, "Saves 15%", percent("15"));
  });

  afterAll(() => cleanup());

  it("holds each side's profile totals and contributions, and none of the move's figures", async () => {
    const analysis = await caller.projection.computeRelocationAnalysis(
      bothOn(ids.profileId),
    );
    expect(Object.keys(analysis).sort()).toEqual(["notes", "scenarios"]);
    assert(analysis.scenarios);
    const { current, relocation } = analysis.scenarios;
    for (const side of [current, relocation])
      expect(Object.keys(side).sort()).toEqual([
        "budgetProfiles",
        "contributions",
      ]);
    expect(relocation.budgetProfiles).toEqual(current.budgetProfiles);
    // Rent $2,000, groceries $600 and dining $200.
    expect(
      current.budgetProfiles.find((p) => p.id === ids.profileId),
    ).toMatchObject({
      name: "Main Budget",
      columnLabels: ["Standard"],
      columnTotals: [2800],
    });
  });

  it("a Budget Profile that is gone, or id 0, on either side: no scenarios", async () => {
    for (const gone of [
      { currentProfileId: 9999 },
      { relocationProfileId: 9999 },
      { currentProfileId: 0 },
    ])
      expect(
        await caller.projection.computeRelocationAnalysis({
          ...bothOn(ids.profileId),
          ...gone,
        }),
      ).toEqual({ scenarios: null });
  });

  it("refuses a typed amount or a purchase's dollars past the money limit, as a save does", async () => {
    const house = {
      name: "House",
      purchasePrice: 300000,
      ongoingMonthlyCost: 1e13,
      purchaseYear: 2030,
    };
    for (const over of [
      { currentExpenseOverride: 1e13 },
      { largePurchases: [house] },
    ])
      await expect(
        caller.projection.computeRelocationAnalysis({
          ...bothOn(ids.profileId),
          ...over,
        }),
      ).rejects.toThrow(/too_big|Too big/i);
  });

  it("a weighted profile's yearly total weighs each column by its months", async () => {
    const weighted = db
      .insert(schema.budgetProfiles)
      .values({
        name: "Summer and winter",
        isActive: false,
        columnLabels: ["Summer", "Winter"],
        columnMonths: [4, 8],
      })
      .returning({ id: schema.budgetProfiles.id })
      .get().id;
    seedBudgetItem(db, weighted, {
      subcategory: "Rent",
      amounts: [3000, 1500],
    });
    const { current } = await scenariosOf(caller, bothOn(weighted));
    // $3,000 × 4 + $1,500 × 8.
    expect(current.budgetProfiles.find((p) => p.id === weighted)).toMatchObject(
      { columnMonths: [4, 8], weightedAnnualTotal: 24000 },
    );
  });

  it("each side saves what its own Contribution Profile says; pay is the same on both", async () => {
    const { current, relocation } = await scenariosOf(caller, {
      ...bothOn(ids.profileId),
      currentContributionProfileId: saves10,
      relocationContributionProfileId: saves15,
    });
    expect(current.contributions.annualContributions).toBe(12_000);
    expect(relocation.contributions.annualContributions).toBe(18_000);
    for (const side of [current, relocation])
      expect(side.contributions.combinedSalary).toBe(120_000);
  });

  it("each side's picker lists the totals its own Contribution Profile spends", async () => {
    const budget = await seedBudgetProfile(db, "Linked line");
    seedBudgetItem(db, budget, { subcategory: "Rent", amounts: [2000] });
    // A budget line linked to the account spends what the account saves.
    seedBudgetItem(db, budget, {
      category: "Savings",
      subcategory: "401k",
      amounts: [0],
      contributionAccountId: account,
    });
    const { current, relocation } = await scenariosOf(caller, {
      ...bothOn(budget),
      currentContributionProfileId: saves10,
      relocationContributionProfileId: null,
    });
    const total = ({ budgetProfiles }: typeof current) =>
      budgetProfiles.find((p) => p.id === budget)?.columnTotals[0];
    // 10% of $120,000 is $1,000 a month; with no Contribution Profile active, nothing is saved.
    expect(total(current)).toBe(3000);
    expect(total(relocation)).toBe(2000);
  });

  it("counts a joint account's contribution, which has no job and no person", async () => {
    const joint = seedAccount(
      db,
      { personId: null, jobId: null },
      seedPerformanceAccount(db, {
        accountType: "brokerage",
        accountLabel: "Joint brokerage",
        ownershipType: "joint",
        parentCategory: "Retirement",
      }),
      {
        accountType: "brokerage",
        taxTreatment: "after_tax",
        ownership: "joint",
      },
    );
    const { relocation } = await scenariosOf(caller, {
      ...bothOn(ids.profileId),
      relocationContributionProfileId: seedProfile(db, "Joint only", {
        [joint]: {
          contributionValue: "250",
          contributionMethod: "fixed_monthly",
        },
      }),
    });
    // $250 a month; this profile sets nothing for the 401(k).
    expect(relocation.contributions.annualContributions).toBe(3000);
  });

  it("reads salaries from the request's Salary Profile, not the active one", async () => {
    const salaryProfileId = seedSalaryProfile(db, {
      name: "Raise Next Year",
      salaries: { [String(ids.jobId)]: salaryEntry({ salary: 210_000 }) },
    });
    const { current, relocation } = await scenariosOf(caller, {
      ...bothOn(ids.profileId),
      salaryProfileId,
    });
    for (const side of [current, relocation])
      expect(side.contributions.combinedSalary).toBe(210_000);
  });

  it("a job with no pay recorded: each side's salary is missing, and a note names the job", async () => {
    const analysis = await caller.projection.computeRelocationAnalysis({
      ...bothOn(ids.profileId),
      salaryProfileId: seedSalaryProfile(db, { name: "Blank", salaries: {} }),
    });
    assert(analysis.scenarios);
    for (const side of Object.values(analysis.scenarios))
      expect(side.contributions.combinedSalary).toBeNull();
    expect(analysis.notes).toEqual([
      'The job at TestCo has no salary in the Salary Profile "Blank", so its pay counts as $0 here. Add its salary in Profiles → Salary.',
    ]);
  });
});

describe("projection.computeRelocationAnalysis, how a contribution is counted", () => {
  it("a second person's pay counts", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { profileId } = seedHousehold(db);
      const partner = await seedPerson(db, "Partner", "1992-06-15");
      seedJob(db, partner, {
        annualSalary: "80000",
        employerName: "PartnerCo",
      });
      const { current } = await scenariosOf(caller, bothOn(profileId));
      expect(current.contributions.combinedSalary).toBe(200_000);
    });
  });

  it("an amount per paycheck is counted over the job's pay schedule; one with no job to give a schedule is left out and named", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const ids = seedHousehold(db);
      const jobless = await seedPerson(db, "No Job", "1992-01-01");
      const healthy = seedAccount(db, ids, ids.perfAcctId);
      const stranded = seedAccount(
        db,
        { personId: jobless, jobId: null },
        ids.perfAcctId,
      );
      const perCheck: AccountValue = {
        contributionValue: "100",
        contributionMethod: "fixed_per_period",
      };
      const { current, relocation } = await scenariosOf(caller, {
        ...bothOn(ids.profileId),
        currentContributionProfileId: seedProfile(db, "One account", {
          [healthy]: perCheck,
        }),
        relocationContributionProfileId: seedProfile(db, "Both accounts", {
          [healthy]: perCheck,
          [stranded]: perCheck,
        }),
      });
      // $100 × 26 paychecks, on both sides.
      expect(current.contributions.annualContributions).toBe(2600);
      expect(relocation.contributions.annualContributions).toBe(2600);
      expect(current.contributions.incompleteAccountIds).toEqual([]);
      expect(relocation.contributions.incompleteAccountIds).toEqual([stranded]);
    });
  });

  it("counts what the bonus check takes for an account set to fromBonus (the contribution summary's rule)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const personId = await seedPerson(db, "Bonus", "1990-01-01");
      db.update(schema.people).set({ isPrimaryUser: true }).run();
      seedPlan(db, personId);
      seedReturnRate(db, 0, "0.07");
      const jobId = seedJob(db, personId, {
        annualSalary: "100000",
        bonusPercent: "0.1",
      });
      const account = seedAccount(
        db,
        { personId, jobId },
        seedPerformanceAccount(db),
      );
      const profileWith = (name: string, fromBonus: boolean) =>
        seedProfile(db, name, {
          [account]: {
            contributionValue: "10",
            contributionMethod: "percent_of_salary",
            ...(fromBonus ? { fromBonus } : {}),
          },
        });
      const { current, relocation } = await scenariosOf(caller, {
        ...bothOn(await seedBudgetProfile(db)),
        currentContributionProfileId: profileWith("From bonus", true),
        relocationContributionProfileId: profileWith("Salary only", false),
      });
      // 10% of $100,000, plus 10% of the $10,000 bonus when taken from it.
      expect(current.contributions.annualContributions).toBeCloseTo(11_000, 0);
      expect(relocation.contributions.annualContributions).toBeCloseTo(
        10_000,
        0,
      );
    });
  });
});
