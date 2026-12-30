/**
 * Money in so far this year, from what is typed to what Contributions and the Dashboard show. Two
 * invented households, worked by hand from their setup before the code was read.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { contributionRouter } from "@/server/routers/contribution";
import { investmentsRouter } from "@/server/routers/investments";
import { netWorthRouter } from "@/server/routers/net-worth";
import { performanceRouter } from "@/server/routers/performance";
import { projectionRouter } from "@/server/routers/projection";
import {
  adminSession,
  createTestCallerFor,
  seedAppSetting,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
  viewerSession,
} from "./setup";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  investments: investmentsRouter,
  netWorth: netWorthRouter,
  performance: performanceRouter,
  projection: projectionRouter,
});
type Test = Awaited<ReturnType<typeof createTestCaller>>;

const open: Test[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.cleanup();
  vi.useRealTimers();
});

const isOn = (day: string) =>
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${day}T12:00:00`) });

async function callerOn(day: string, session = adminSession) {
  isOn(day);
  const t = await createTestCaller(session);
  open.push(t);
  return t;
}

type Amount = [
  account: Parameters<typeof seedContributionAccount>[1],
  contributionMethod: string,
  contributionValue: string,
];
/** Adds the contributions and turns them on. */
function contributes(db: Test["db"], amounts: Amount[]) {
  const contributionAccounts = Object.fromEntries(
    amounts.map(([account, contributionMethod, contributionValue]) => [
      String(seedContributionAccount(db, account)),
      { contributionMethod, contributionValue },
    ]),
  );
  const value = seedContributionProfile(db, {
    contributionActiveFields: { contributionAccounts },
  });
  db.insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
    .onConflictDoUpdate({
      target: sqliteSchema.appSettings.key,
      set: { value },
    })
    .run();
}

async function cardsOf(t: Test) {
  const s = await t.caller.contribution.computeSummary();
  return [...s.people.flatMap((p) => p.accountTypes), ...s.jointAccountTypes];
}
type Cards = Awaited<ReturnType<typeof cardsOf>>;
const totalOf = (cards: Cards, view: "ytd" | "blended") =>
  roundToCents(sumBy(cards, (c) => c.views[view].totalContrib));

/**
 * Ada and Ben, paid every two weeks from Friday January 9, 2026. Ada puts $300 a check in her
 * 401(k) and her employer $3,600 a year: $438.46 a check together, $11,400 a year. Ben puts $200
 * in his, and his employer $3,200 a year: $323.08, $8,400. Ada pays $300 a month into an HSA.
 * Ada earns $95,000 and Ben $70,000. No account has a feed. Each account's record holds the checks
 * and months due by `recorded`, the day Performance was last updated.
 */
async function adaAndBen(
  day: string,
  recorded: { through: string; checks: number; months: number },
  session = adminSession,
) {
  const t = await callerOn(day, session);
  const { db } = t;
  const people = await Promise.all(
    ["Ada", "Ben"].map((name) => seedPerson(db, name, "1988-05-05")),
  );
  const jobs = people.map((id, i) =>
    seedJob(db, id, {
      annualSalary: ["95000", "70000"][i]!,
      payPeriod: "biweekly",
      anchorPayDate: "2026-01-09",
    }),
  );
  const { checks, months } = recorded;
  const tracked = (
    owner: number,
    accountType: "401k" | "hsa",
    own: number,
    employer: number,
  ) => {
    const account = {
      institution: "Example Bank",
      accountLabel: `${accountType} ${owner}`,
      ownerPersonId: people[owner]!,
    };
    const id = seedPerformanceAccount(db, { ...account, accountType });
    const total = (own + employer).toFixed(2);
    const row = db
      .insert(sqliteSchema.accountPerformance)
      .values({
        ...account,
        year: 2026,
        beginningBalance: "0",
        totalContributions: total,
        employerContributions: employer.toFixed(2),
        figuresThrough: recorded.through,
        yearlyGainLoss: "0",
        endingBalance: total,
        parentCategory: "Retirement",
        performanceAccountId: id,
      })
      .returning()
      .get();
    return { id, row };
  };
  const ada = tracked(0, "401k", 300 * checks, (3600 * checks) / 26);
  const ben = tracked(1, "401k", 200 * checks, (3200 * checks) / 26);
  const hsa = tracked(0, "hsa", 300 * months, 0);
  const plan = (owner: number, accountId: number, employer: string) => ({
    personId: people[owner]!,
    jobId: jobs[owner]!,
    accountType: "401k",
    employerMatchType: "fixed_annual" as const,
    employerMatchValue: employer,
    performanceAccountId: accountId,
  });
  contributes(db, [
    [plan(0, ada.id, "3600"), "fixed_per_period", "300"],
    [plan(1, ben.id, "3200"), "fixed_per_period", "200"],
    [
      {
        personId: people[0]!,
        accountType: "hsa",
        taxTreatment: "hsa",
        performanceAccountId: hsa.id,
      },
      "fixed_monthly",
      "300",
    ],
  ]);
  seedAppSetting(
    db,
    "performance_last_updated",
    `${recorded.through}T18:00:00.000Z`,
  );
  // Net Worth has a row for the year in progress once there is a snapshot.
  seedSnapshot(db, recorded.through, [
    { performanceAccountId: ada.id, amount: "50000" },
  ]);
  return { t, ada };
}

/** Saves one check more into Ada's 401(k) record than June 30's, and nothing else. */
const saveAdaOnly = ({ t, ada }: Awaited<ReturnType<typeof adaAndBen>>) => {
  const typed = (438.4615 * 14).toFixed(2);
  return t.caller.performance.batchUpdateAccounts({
    accounts: [
      {
        id: ada.row.id,
        totalContributions: typed,
        employerContributions: ((3600 / 26) * 14).toFixed(2),
        distributions: "0",
        rollovers: "0",
        fees: "0",
        endingBalance: typed,
        yearlyGainLoss: "0",
      },
    ],
  });
};

const JUNE_30 = { through: "2026-06-30", checks: 13, months: 6 };
const NOV_30 = { through: "2026-11-30", checks: 24, months: 11 };

describe("a couple with no feeds, Performance typed at a month's end", () => {
  it.each([
    // $11,700 recorded, one check ($761.54) and July's $300.
    { day: "2026-07-15", recorded: JUNE_30, soFar: 12_761.54 },
    // $21,576.92 recorded, the Dec 11 check and December's $300.
    { day: "2026-12-20", recorded: NOV_30, soFar: 22_638.46 },
    // The Dec 25 check too: the whole year.
    { day: "2026-12-29", recorded: NOV_30, soFar: 23_400 },
  ])(
    "has $soFar in on $day, and $23,400 at Year-end, for every viewer",
    async ({ day, recorded, soFar }) => {
      for (const session of [adminSession, viewerSession]) {
        const { t } = await adaAndBen(day, recorded, session);
        const cards = await cardsOf(t);
        expect(totalOf(cards, "ytd")).toBeCloseTo(soFar, 1);
        expect(totalOf(cards, "blended")).toBeCloseTo(23_400, 1);
        expect(cards.every((c) => c.soFar.isEstimated)).toBe(true);
      }
      const { t } = await adaAndBen(day, recorded);
      const { total } = await t.caller.investments.computeSavingsThisYear();
      expect(total.saved).toBeCloseTo(soFar, 1);
      expect(total.yearEnd).toBeCloseTo(23_400, 1);
    },
  );

  it("keeps the other accounts' estimates when one account is saved", async () => {
    const household = await adaAndBen("2026-07-15", JUNE_30);
    const { t } = household;
    await saveAdaOnly(household);
    const cards = await cardsOf(t);
    expect(totalOf(cards, "ytd")).toBeCloseTo(12_761.54, 1);
    expect(cards.filter((c) => c.soFar.isEstimated)).toHaveLength(2);
    // The next check into Ada's account is estimated from the day it was typed.
    isOn("2026-07-25");
    expect(totalOf(await cardsOf(t), "ytd")).toBeCloseTo(12_761.54 + 761.54, 1);
  });

  /** This year's rate on Compare Years, in percent. */
  const compareRate = async (t: Test) => {
    const { sections } = await t.caller.projection.readings.getYearCompare({
      yearA: 2025,
      yearB: 2026,
    });
    return sections!.savingsRate.rows[0]!.later! * 100;
  };

  // $12,761.54 ÷ 14 of the 26 checks on $165,000 ($88,846.15).
  it("has put in 14.36% of its pay by July 15, one account saved or not, for every viewer", async () => {
    const rates: number[] = [];
    for (const session of [adminSession, viewerSession]) {
      const { t } = await adaAndBen("2026-07-15", JUNE_30, session);
      rates.push(await compareRate(t));
    }
    const household = await adaAndBen("2026-07-15", JUNE_30);
    await saveAdaOnly(household);
    rates.push(await compareRate(household.t));
    expect(rates.map((rate) => rate.toFixed(2))).toEqual([
      "14.36",
      "14.36",
      "14.36",
    ]);
  });

  // Net Worth shows the same rate. The two 401(k)s hold $10,661.54 of it: 12.00%.
  it("has the same rate on Net Worth, the 401(k)s' part 12.00%, and none in a brokerage", async () => {
    const { t } = await adaAndBen("2026-07-15", JUNE_30);
    const { years } = await t.caller.netWorth.computeDetailedHistory();
    const { portfolio, retirement, brokerage } = years.find(
      (y) => y.isCurrent,
    )!.contributionRates;
    expect(portfolio.rate! * 100).toBeCloseTo(14.364, 3);
    expect(retirement.rate! * 100).toBeCloseTo(12, 2);
    expect(brokerage).toEqual({ rate: 0, isEstimated: false });
    expect([portfolio.isEstimated, retirement.isEstimated]).toEqual([
      true,
      true,
    ]);
  });

  it.each([
    ["last year", "2025-10-01T12:00:00.000Z"],
    // She linked the 401(k) after a first sync that day, and synced again.
    ["an hour before", "2026-09-01T11:00:00.000Z"],
  ])(
    "keeps the checks between Ada's typed day and her new feed's first deposit, SimpleFIN first synced %s",
    async (_, firstSynced) => {
      const { t, ada } = await adaAndBen("2026-09-04", JUNE_30);
      const { db } = t;
      // Her 401(k) was first stored on September 1, so it sends nothing from before August 27, and
      // the September 4 check is its first deposit.
      seedAppSetting(db, "simplefin_investments_first_synced_at", firstSynced);
      const simplefinAccountId = db
        .insert(sqliteSchema.simplefinAccounts)
        .values({
          externalAccountId: "ada-401k",
          orgName: "Example Bank",
          accountName: "401(k)",
          lastBalance: "8000",
          linkedPerformanceAccountId: ada.id,
        })
        .returning()
        .get().id;
      db.insert(sqliteSchema.simplefinAccountBalances)
        .values({
          simplefinAccountId,
          balanceDate: new Date("2026-08-31T12:00:00.000Z"),
          createdAt: new Date("2026-09-01T12:00:00.000Z"),
          balance: "7500",
        })
        .run();
      db.insert(sqliteSchema.investmentTransactions)
        .values({
          simplefinAccountId,
          externalId: "sep-4",
          posted: "2026-09-04",
          amount: "438.46",
          description: "CONTRIBUTION",
          pending: false,
        })
        .run();
      const cards = await cardsOf(t);
      // 18 checks of $761.54 and eight months of $300; the deposit is the one part not estimated.
      expect(totalOf(cards, "ytd")).toBeCloseTo(16_107.69, 1);
      expect(totalOf(cards, "blended")).toBeCloseTo(23_400, 1);
    },
  );
});

/**
 * Alex earns $104,000, paid every two weeks from January 9: 13 of 26 checks by June 30. None of
 * these contributions is linked to a tracked account: $300 a month to a Roth IRA, $50 a check to
 * an HSA, $200 a month to a joint brokerage, and Sam's $1,000 once a year to an IRA.
 */
async function alexAndSam(trackedIra: boolean) {
  const t = await callerOn("2026-06-30");
  const { db } = t;
  const alex = await seedPerson(db, "Alex", "1988-05-05");
  const sam = await seedPerson(db, "Sam", "1988-05-05");
  // On a joint return Alex's pay lets Sam, who has none, put money in an IRA.
  seedAppSetting(db, SK_TAX_FILING_STATUS, "MFJ");
  const jobId = seedJob(db, alex, {
    annualSalary: "104000",
    anchorPayDate: "2026-01-09",
  });
  if (trackedIra)
    seedPerformanceAccount(db, {
      institution: "Example Bank",
      accountType: "ira",
      accountLabel: "Alex IRA",
      ownerPersonId: alex,
    });
  const ira = { accountType: "ira", taxTreatment: "tax_free" } as const;
  contributes(db, [
    [{ ...ira, personId: alex }, "fixed_monthly", "300"],
    [
      { personId: alex, jobId, accountType: "hsa", taxTreatment: "hsa" },
      "fixed_per_period",
      "50",
    ],
    [
      {
        ownership: "joint",
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
      },
      "fixed_monthly",
      "200",
    ],
    [{ ...ira, personId: sam }, "fixed_annual", "1000"],
  ]);
  const cards = (await cardsOf(t)).map((c) => [
    c.views.ytd.totalContrib,
    c.soFar.notRecorded === "all" ? "not recorded" : c.soFar.isEstimated,
    c.views.blended.totalContrib,
  ]);
  const { total } = await t.caller.investments.computeSavingsThisYear();
  return { cards, saved: [total.saved, total.estimated] };
}

describe("contributions linked to no tracked account", () => {
  it("have their plan so far, estimated, and a once-a-year amount isn't recorded", async () => {
    const { cards, saved } = await alexAndSam(false);
    expect(cards).toHaveLength(4);
    expect(cards).toEqual(
      expect.arrayContaining([
        [1_800, true, 3_600],
        [650, true, 1_300],
        [1_200, true, 2_400],
        [0, "not recorded", 1_000],
      ]),
    );
    expect(saved).toEqual([3_650, 3_650]);
  });

  it("aren't recorded beside a tracked account of their type", async () => {
    const { cards, saved } = await alexAndSam(true);
    expect(cards).toContainEqual([0, "not recorded", 3_600]);
    expect(cards).toContainEqual([650, true, 1_300]);
    expect(saved).toEqual([1_850, 1_850]);
  });
});
