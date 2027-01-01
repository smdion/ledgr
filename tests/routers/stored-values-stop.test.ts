/**
 * A saved value Ledgr can't use stops the pages that need it, each time with a way out: the plan
 * fails naming the value, the screen that holds its setting still opens, and that screen's own
 * save (or delete) lets the plan run again. The bad values go in by SQL: every save refuses them.
 */
import "./setup-mocks";
import { eq, sql, type SQL } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import type { StoredProblem } from "@/lib/config/stored-problems";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import { StoredValuesRefused } from "@/server/services/stored-values/refusal";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { growthModelRouter } from "@/server/routers/growth-model";
import { netWorthRouter } from "@/server/routers/net-worth";
import { paycheckRouter } from "@/server/routers/paycheck";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";
import { settingsRouter } from "@/server/routers/settings";
import { versionRouter } from "@/server/routers/version";
import { activateProfile } from "../helpers/active-profile";
import {
  adminSession,
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedSalaryProfile,
  seedStandardDataset,
} from "./setup";

const createTestCaller = createTestCallerFor({
  contributionProfile: contributionProfileRouter,
  growthModel: growthModelRouter,
  netWorth: netWorthRouter,
  paycheck: paycheckRouter,
  projection: projectionRouter,
  retirement: retirementRouter,
  salaryProfile: salaryProfileRouter,
  settings: settingsRouter,
  version: versionRouter,
});

const SALARY_ENTRY = { ...BLANK_SALARY_ENTRY, salary: 120_000 };
const TEN_PERCENT = {
  contributionValue: "10",
  contributionMethod: "percent_of_salary",
} as const;

async function openHousehold() {
  const ctx = await createTestCaller(adminSession);
  const { db } = ctx;
  const { personId, jobId, perfAcctId } = seedStandardDataset(db);
  const { id: profileId } = db
    .insert(schema.retirementProfiles)
    .values({ name: "Main plan", growthChoice: "default", isActive: true })
    .returning({ id: schema.retirementProfiles.id })
    .get();
  db.insert(schema.retirementProfilePeople)
    .values({
      profileId,
      personId,
      retirementAge: 65,
      endAge: 90,
      socialSecurityPia: "2500",
      ssStartAge: 67,
      salaryAnnualIncrease: "0.02",
    })
    .run();
  db.insert(schema.retirementSettings)
    .values({
      profileId,
      personId,
      annualInflation: "0.03",
      filingStatus: "Single",
    })
    .run();
  const salaryId = seedSalaryProfile(db, {
    name: "Today",
    salaries: { [String(jobId)]: SALARY_ENTRY },
  });
  activateProfile(db, "salary", salaryId);
  const accountId = seedContributionAccount(db, {
    personId,
    jobId,
    performanceAccountId: perfAcctId,
  });
  const contributionId = seedContributionProfile(db, {
    name: "Now",
    contributionActiveFields: {
      contributionAccounts: { [String(accountId)]: TEN_PERCENT },
    },
  });
  activateProfile(db, "contribution", contributionId);
  const ids = { personId, jobId, profileId, salaryId, accountId };
  return { ...ctx, ...ids, contributionId };
}
type Household = Awaited<ReturnType<typeof openHousehold>>;

let h: Household;
beforeEach(async () => {
  h = await openHousehold();
});
afterEach(() => h.cleanup());

const plan = () => h.caller.projection.computeProjection({});

/** What a call stopped on; [] when it ran. */
async function stoppedOn(call: Promise<unknown>): Promise<StoredProblem[]> {
  try {
    await call;
  } catch (error) {
    if (error instanceof StoredValuesRefused) return [...error.problems];
    throw error;
  }
  return [];
}

/** Puts a bad value in, and checks the plan names it, its editor opens over it, and the editor's
 *  save clears it. */
async function wayForward(row: {
  bad: () => void;
  record: string;
  says: string;
  fix: StoredProblem["fix"];
  opens: () => Promise<unknown>;
  save: () => Promise<unknown>;
}) {
  expect(await stoppedOn(plan())).toEqual([]);
  row.bad();
  expect(await stoppedOn(plan())).toEqual([
    { record: row.record, problem: row.says, fix: row.fix },
  ]);
  await row.opens();
  await row.save();
  expect(await stoppedOn(plan())).toEqual([]);
}

/** Everything Profiles → Retirement reads. */
const retirementScreen = () =>
  Promise.all([
    h.caller.projection.getProjectionMetadata({}),
    h.caller.growthModel.get({ retirementProfileId: h.profileId }),
    h.caller.retirement.retirementProfiles.list(),
  ]);

type SettingsSave = Partial<
  Parameters<
    Household["caller"]["retirement"]["retirementSettings"]["upsert"]
  >[0]
>;
const saveSettings = (fields: SettingsSave) =>
  h.caller.retirement.retirementSettings.upsert({
    profileId: h.profileId,
    personId: h.personId,
    ...fields,
  });

describe("a Retirement Profile's setting", () => {
  const settings: [
    string,
    Partial<Record<keyof typeof schema.retirementSettings.$inferSelect, SQL>>,
    string,
    SettingsSave,
  ][] = [
    [
      "spending strategy",
      { withdrawalStrategy: sql`'abc'` },
      `the spending strategy is saved as "abc", which isn't a choice in Ledgr`,
      { withdrawalStrategy: "fixed" },
    ],
    [
      "withdrawal routing",
      { withdrawalRoutingMode: sql`'abc'` },
      `the withdrawal routing is saved as "abc", which isn't a choice in Ledgr`,
      { withdrawalRoutingMode: "waterfall" },
    ],
    [
      "filing status",
      { filingStatus: sql`'abc'` },
      `the filing status is saved as "abc", which isn't a choice in Ledgr`,
      { filingStatus: null },
    ],
    [
      "withdrawal order",
      { withdrawalOrder: sql`'["401k", "abc"]'` },
      `the withdrawal order is saved as "["401k","abc"]", which Ledgr can't read`,
      { withdrawalOrder: null },
    ],
    [
      "withdrawal splits",
      { withdrawalSplits: sql`'{"abc": 1}'` },
      `the withdrawal splits are saved as "{"abc":1}", which Ledgr can't read`,
      { withdrawalSplits: null },
    ],
    [
      "inflation rate",
      { annualInflation: sql`'0.9'` },
      "the inflation rate is saved as 90%, which is outside -10% to 20%",
      { annualInflation: "0.025" },
    ],
    [
      "spending raise",
      { spendingRaise: sql`'5'` },
      "the spending raise is saved as 500%, which is outside -10% to 20%",
      { spendingRaise: "0.02" },
    ],
    [
      "tax multiplier",
      { taxMultiplier: sql`'9'` },
      `the tax multiplier is saved as "9", which is outside 0 to 3`,
      { taxMultiplier: "1" },
    ],
  ];

  it.each(settings)("%s", async (_name, bad, says, fixed) => {
    await wayForward({
      bad: () => h.db.update(schema.retirementSettings).set(bad).run(),
      record: 'Retirement Profile "Main plan"',
      says,
      fix: "retirement",
      opens: retirementScreen,
      save: () => saveSettings(fixed),
    });
  });
});

describe("a Retirement Profile's own field", () => {
  const update = (
    fields: Omit<
      Parameters<
        Household["caller"]["retirement"]["retirementProfiles"]["update"]
      >[0],
      "id"
    >,
  ) =>
    h.caller.retirement.retirementProfiles.update({
      id: h.profileId,
      ...fields,
    });
  const growth = () => ({ retirementProfileId: h.profileId });
  const fields: [
    string,
    Partial<Record<keyof typeof schema.retirementProfiles.$inferSelect, SQL>>,
    string,
    () => Promise<unknown>,
  ][] = [
    [
      "growth choice",
      { growthChoice: sql`'abc'` },
      `the growth choice is saved as "abc", which isn't a choice in Ledgr`,
      () =>
        h.caller.growthModel.setGrowthChoice({
          ...growth(),
          growthChoice: "default",
        }),
    ],
    [
      "returns choice",
      { returnSource: sql`'abc'` },
      `the returns choice is saved as "abc", which isn't a choice in Ledgr`,
      () =>
        h.caller.growthModel.setReturnSource({
          ...growth(),
          returnSource: "history",
        }),
    ],
    [
      "FI target spending",
      { fiSpending: sql`'abc'` },
      `the FI target spending is saved as "abc", which isn't a choice in Ledgr`,
      () => update({ fiSpending: "todays_budget" }),
    ],
    [
      "Retirement budget column",
      { retirementBudgetColumn: sql`-3` },
      `the Retirement budget column is saved as "-3", which Ledgr can't read`,
      () => update({ retirementBudgetColumn: 0 }),
    ],
    [
      "Retirement budget column, by typing an amount",
      { retirementBudgetColumn: sql`-3` },
      `the Retirement budget column is saved as "-3", which Ledgr can't read`,
      () => update({ retirementBudgetAmount: 60_000 }),
    ],
    [
      "Retirement budget amount",
      { retirementBudgetAmount: sql`'-5'` },
      `the Retirement budget amount is saved as "-5", which Ledgr can't read`,
      () => update({ retirementBudgetAmount: 60_000 }),
    ],
  ];

  it.each(fields)("%s", async (_name, bad, says, save) => {
    await wayForward({
      bad: () => h.db.update(schema.retirementProfiles).set(bad).run(),
      record: 'Retirement Profile "Main plan"',
      says,
      fix: "retirement",
      opens: retirementScreen,
      save,
    });
  });

  it("a person's raise", async () => {
    await wayForward({
      bad: () =>
        h.db
          .update(schema.retirementProfilePeople)
          .set({ salaryAnnualIncrease: "-2" })
          .run(),
      record: 'Retirement Profile "Main plan"',
      says: "Test Person's raise is saved as -200%, which is below -100%",
      fix: "retirement",
      opens: retirementScreen,
      save: () =>
        h.caller.retirement.retirementSettings.upsertPersonRaiseRate({
          profileId: h.profileId,
          personId: h.personId,
          salaryAnnualIncrease: "0.03",
        }),
    });
  });
});

describe("Changes by year", () => {
  const set = () => ({
    overrideType: "decumulation" as const,
    profileId: h.profileId,
  });
  const good = { year: 2060, rothConversionTarget: 0.12 };
  const badYear = {
    bad: () =>
      h.db
        .insert(schema.projectionOverrides)
        .values({
          ...set(),
          overrides: [{ year: 2058, rothConversionTarget: "a lot" }, good],
        })
        .run(),
    record: 'Retirement Profile "Main plan"',
    says: "2058 in Changes by year is saved in a form Ledgr can't read",
    fix: "changesByYear" as const,
    opens: async () => {
      const { projectionOverrides } = h.caller.retirement;
      expect(await projectionOverrides.get(set())).toEqual([good]);
      expect(await projectionOverrides.listUnreadableYears(set())).toEqual([
        "2058",
      ]);
    },
  };

  it("a year, by deleting it: the other years stay", async () => {
    const { projectionOverrides } = h.caller.retirement;
    await wayForward({
      ...badYear,
      save: () => projectionOverrides.deleteUnreadable(set()),
    });
    expect(await projectionOverrides.get(set())).toEqual([good]);
  });

  it("a year, by typing it again; a save of another year keeps it until then", async () => {
    const { projectionOverrides } = h.caller.retirement;
    await wayForward({
      ...badYear,
      save: async () => {
        await projectionOverrides.save({ ...set(), overrides: [good] });
        await badYear.opens();
        await projectionOverrides.save({
          ...set(),
          overrides: [{ year: 2058, rothConversionTarget: 0.22 }, good],
        });
      },
    });
  });
});

describe("the other pages a plan reads from", () => {
  it("the Portfolio Snapshot pick", async () => {
    await wayForward({
      bad: () =>
        h.db
          .insert(schema.appSettings)
          .values({ key: SK_RETIREMENT_SNAPSHOT_ID, value: "abc" })
          .run(),
      record: "Retirement",
      says: "the Portfolio Snapshot is saved in a form Ledgr can't read",
      fix: "snapshot",
      opens: () => h.caller.netWorth.listSnapshotTotals(),
      save: () =>
        h.caller.settings.appSettings.upsert({
          key: SK_RETIREMENT_SNAPSHOT_ID,
          value: null,
        }),
    });
  });

  it("a salary", async () => {
    const [job] = h.db.select().from(schema.jobs).all();
    await wayForward({
      bad: () =>
        h.db
          .update(schema.salaryProfiles)
          .set({ salaries: sql`${`{"${h.jobId}": "abc"}`}` })
          .run(),
      record: 'Salary Profile "Today"',
      says: `the salary for ${job!.employerName} is saved in a form Ledgr can't read`,
      fix: "salary",
      opens: () =>
        Promise.all([
          h.caller.salaryProfile.list(),
          h.caller.salaryProfile.getById({ id: h.salaryId }),
        ]),
      save: () =>
        h.caller.salaryProfile.patchEntry({
          id: h.salaryId,
          jobId: h.jobId,
          fields: SALARY_ENTRY,
        }),
    });
  });

  const contributions = (entry: unknown) => () =>
    h.db
      .update(schema.contributionProfiles)
      .set({
        contributionActiveFields: sql`${JSON.stringify({ contributionAccounts: { [h.accountId]: entry } })}`,
      })
      .run();
  /** Everything Profiles → Contributions reads. */
  const contributionsScreen = () =>
    Promise.all([
      h.caller.contributionProfile.list(),
      h.caller.contributionProfile.getComparisonData(),
      h.caller.contributionProfile.getById({ id: h.contributionId }),
      h.caller.paycheck.deductions.list(),
    ]);
  const saveEntry = (
    fields: Parameters<
      Household["caller"]["contributionProfile"]["setAccountActiveFields"]
    >[0]["fields"],
  ) =>
    h.caller.contributionProfile.setAccountActiveFields({
      profileId: h.contributionId,
      accountId: h.accountId,
      fields,
    });

  it("a contribution", async () => {
    await wayForward({
      bad: contributions("abc"),
      record: 'Contribution Profile "Now"',
      says: expect.stringMatching(
        /^the contribution for .+ is saved in a form Ledgr can't read$/,
      ) as string,
      fix: "contributions",
      opens: contributionsScreen,
      save: () => saveEntry(TEN_PERCENT),
    });
  });

  it("a contribution whose employer match can't be read", async () => {
    await wayForward({
      bad: contributions({ ...TEN_PERCENT, employerMatchType: "abc" }),
      record: 'Contribution Profile "Now"',
      says: expect.stringMatching(
        /^the contribution for .+ is saved in a form Ledgr can't read$/,
      ) as string,
      fix: "contributions",
      opens: contributionsScreen,
      save: () => saveEntry({ employerMatchType: "none" }),
    });
  });

  it("an account's employer match of a type Ledgr doesn't have", async () => {
    await wayForward({
      bad: () =>
        h.db
          .update(schema.contributionAccounts)
          .set({ employerMatchType: sql`'abc'` })
          .run(),
      record: 'Contribution Profile "Now"',
      says: expect.stringMatching(
        /^the employer match for .+ is saved as "abc", which isn't a choice in Ledgr$/,
      ) as string,
      fix: "contributions",
      opens: contributionsScreen,
      save: () => saveEntry({ employerMatchType: "none" }),
    });
  });
});

describe("only the pages that need the value stop", () => {
  it("a bad spending strategy stops the plan, not Net Worth or Paycheck", async () => {
    h.db
      .update(schema.retirementSettings)
      .set({ withdrawalStrategy: sql`'abc'` })
      .run();
    expect(await stoppedOn(plan())).toHaveLength(1);
    await h.caller.netWorth.computeSummary();
    await h.caller.paycheck.computeSummary({});
  });

  it("a returns choice stops nothing while the growth choice has rates of its own", async () => {
    h.db
      .update(schema.retirementProfiles)
      .set({ growthChoice: "moneyGuy", returnSource: sql`'abc'` })
      .run();
    expect(await stoppedOn(plan())).toEqual([]);
  });
});

it("a Contribution Profile a later year switches to stops the plan too", async () => {
  const later = seedContributionProfile(h.db, {
    name: "Later",
    contributionActiveFields: { contributionAccounts: {} },
  });
  h.db
    .insert(schema.retirementSalaryOverrides)
    .values({
      profileId: h.profileId,
      personId: h.personId,
      projectionYear: 2030,
      overrideSalary: "130000",
      contributionProfileId: later,
    })
    .run();
  expect(await stoppedOn(plan())).toEqual([]);
  h.db
    .update(schema.contributionProfiles)
    .set({
      contributionActiveFields: sql`${JSON.stringify({ contributionAccounts: { [h.accountId]: "abc" } })}`,
    })
    .where(eq(schema.contributionProfiles.id, later))
    .run();
  expect(await stoppedOn(plan())).toEqual([
    expect.objectContaining({
      record: 'Contribution Profile "Later"',
      fix: "contributions",
    }),
  ]);
});

it("a save of another setting keeps the value it doesn't set", async () => {
  h.db
    .update(schema.retirementSettings)
    .set({ filingStatus: sql`'abc'` })
    .run();
  await saveSettings({ taxMultiplier: "1.2" });
  expect(h.db.select().from(schema.retirementSettings).get()).toMatchObject({
    filingStatus: "abc",
    taxMultiplier: "1.2",
  });
});

describe("several at once", () => {
  it("are named together, on the plan and once a backup is restored", async () => {
    h.db
      .update(schema.retirementSettings)
      .set({ withdrawalStrategy: sql`'abc'`, filingStatus: sql`'abc'` })
      .run();
    h.db
      .update(schema.retirementProfilePeople)
      .set({ salaryAnnualIncrease: "-2" })
      .run();
    const found = await stoppedOn(plan());
    expect(found).toHaveLength(3);
    expect(await h.caller.version.listStoredProblems()).toEqual(found);
  });
});
