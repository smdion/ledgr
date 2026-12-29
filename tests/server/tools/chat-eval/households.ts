/** The chat eval's made-up households, each seeded into an empty test database. The values
 *  the eval's expected facts come from are exported beside the seeding. */
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { vi } from "vitest";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import { YnabClient } from "@/lib/budget-api/ynab-client";
import { encryptJson } from "@/lib/crypto";
import * as schema from "@/lib/db/schema-sqlite";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_BUDGET_ACTIVE_COLUMN,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";
import {
  seedAppSetting,
  seedBudgetItem,
  seedContributionAccount,
  seedContributionProfile,
  seedFirstProfileWithRaise,
  seedJob,
  seedPerformanceAccount,
  seedRetirementProfilePerson,
  seedSnapshot,
} from "../../../routers/setup";

type Db = BetterSQLite3Database<typeof schema>;
type Settings = typeof schema.retirementSettings.$inferInsert;

export const ALEX = { name: "Alex", born: "1985-03-01", retiresAt: 62 };
export const SAM = { name: "Sam", born: "1987-09-01", retiresAt: 58 };
export const RETIREMENT_YEAR = {
  alex: 1985 + ALEX.retiresAt,
  sam: 1987 + SAM.retiresAt,
};

export const INFLATION = 0.025;
export const SPENDING_RAISE = 0.02;
export const RETURN_NOW = 0.06;
export const RETURN_LATER = 0.045;
export const SNAPSHOT_DATE = "2025-01-15";
export const RETIREMENT_MONEY = 300_000;
export const PORTFOLIO_MONEY = 50_000;
/** The year end with no taxes recorded. */
export const UNRECORDED_YEAR = 2024;
/** The year before the test clock's, and the tax recorded for it. */
export const LAST_YEAR = 2025;
export const LAST_YEAR_TAXES = 31_000;

export const BUDGET_COLUMNS = ["Lean", "Usual", "Generous"];
const BUDGET_ITEMS = [
  { category: "Essentials", subcategory: "Rent", amounts: [1800, 2000, 2200] },
  {
    category: "Essentials",
    subcategory: "Groceries",
    amounts: [500, 600, 700],
  },
  { category: "Lifestyle", subcategory: "Dining", amounts: [100, 200, 400] },
];
export const ACTIVE_COLUMN = 1;
/** The active column's month: its items added. */
export const MONTHLY_BUDGET = BUDGET_ITEMS.reduce(
  (sum, item) => sum + (item.amounts[ACTIVE_COLUMN] ?? 0),
  0,
);

/** The household's saved return status, the W-4 box its jobs hold (a W-4 never stands in for it). */
function filesJointly(db: Db) {
  seedAppSetting(db, SK_TAX_FILING_STATUS, "MFJ");
}

/** A person born on `born`; the first one seeded is the primary person. */
function person(db: Db, p: { name: string; born: string }, primary: boolean) {
  return db
    .insert(schema.people)
    .values({ name: p.name, dateOfBirth: p.born, isPrimaryUser: primary })
    .returning({ id: schema.people.id })
    .get().id;
}

function budget(db: Db) {
  const profileId = db
    .insert(schema.budgetProfiles)
    .values({
      name: "Home Budget",
      isActive: true,
      columnLabels: BUDGET_COLUMNS,
    })
    .returning({ id: schema.budgetProfiles.id })
    .get().id;
  for (const item of BUDGET_ITEMS) seedBudgetItem(db, profileId, item);
  seedAppSetting(db, SK_BUDGET_ACTIVE_COLUMN, ACTIVE_COLUMN);
}

/** A 401(k) and a brokerage account outside retirement, at one snapshot. */
function accounts(db: Db, retirement: number, portfolio: number) {
  const retirementId = seedPerformanceAccount(db);
  const brokerageId = seedPerformanceAccount(db, {
    accountType: "brokerage",
    accountLabel: "Fidelity Brokerage Account",
    parentCategory: "Portfolio",
  });
  seedSnapshot(db, SNAPSHOT_DATE, [
    { performanceAccountId: retirementId, amount: String(retirement) },
    {
      performanceAccountId: brokerageId,
      amount: String(portfolio),
      taxType: "afterTax",
      accountType: "brokerage",
    },
  ]);
  return retirementId;
}

/** 401(k) saving of 10% of salary through the job's payroll, in the active Contribution
 *  profile. An account with no job is paid outside payroll. */
function saving(
  db: Db,
  personId: number,
  jobId: number,
  performanceAccountId: number,
) {
  const account = seedContributionAccount(db, {
    personId,
    jobId,
    performanceAccountId,
  });
  const profileId = seedContributionProfile(db, {
    name: "Saving",
    contributionActiveFields: {
      contributionAccounts: {
        [String(account)]: {
          contributionMethod: "percent_of_salary",
          contributionValue: "10",
        },
      },
      deductions: {},
    },
  });
  // A new database already names an active profile.
  db.insert(schema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: { value: profileId },
    })
    .run();
}

/** The Retirement settings row, return table and first Retirement profile, the person's
 *  own row there holding their retirement age and no Social Security. */
function plan(
  db: Db,
  personId: number,
  {
    retirementAge = ALEX.retiresAt,
    ...settings
  }: Partial<Settings> & { retirementAge?: number },
) {
  db.insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: String(RETURN_LATER),
      annualInflation: String(INFLATION),
      spendingRaise: String(SPENDING_RAISE),
      ...settings,
    })
    .run();
  db.insert(schema.returnRateTable)
    .values([
      { age: 30, rateOfReturn: String(RETURN_NOW) },
      { age: ALEX.retiresAt, rateOfReturn: String(RETURN_LATER) },
      // The tool reads the rate in retirement only from a row at this exact age.
      { age: ALEX.retiresAt + 1, rateOfReturn: String(RETURN_LATER) },
    ])
    .run();
  return seedFirstProfileWithRaise(db, "0.03", {
    retirementAge,
    endAge: 92,
    socialSecurityPia: "0",
  });
}

/** A year end, with nothing recorded for tax unless given. */
function yearEnd(db: Db, year: number, taxesPaid?: number) {
  db.insert(schema.netWorthAnnual)
    .values({
      yearEndDate: `${year}-12-31`,
      grossIncome: "190000",
      combinedAgi: "170000",
      cash: "20000",
      houseValue: "0",
      retirementTotal: "260000",
      hsa: "0",
      ltBrokerage: "40000",
      espp: "0",
      rBrokerage: "0",
      otherAssets: "0",
      mortgageBalance: "0",
      otherLiabilities: "0",
      taxFreeTotal: "0",
      taxDeferredTotal: "260000",
      portfolioTotal: "300000",
      portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      ...(taxesPaid === undefined ? {} : { taxesPaid: String(taxesPaid) }),
    })
    .run();
}

/** Alex and Sam, both earning; Sam retires two years first. Fixed, three budget
 *  columns with the middle one active, a brokerage account outside retirement. */
export async function couple(
  db: Db,
  settings: Partial<Settings> = {},
  retirementMoney = RETIREMENT_MONEY,
) {
  const alex = person(db, ALEX, true);
  const job = seedJob(db, alex, { annualSalary: "120000" });
  const sam = person(db, SAM, false);
  seedJob(db, sam, { annualSalary: "80000", employerName: "OtherCo" });
  filesJointly(db);
  budget(db);
  const account = accounts(db, retirementMoney, PORTFOLIO_MONEY);
  saving(db, alex, job, account);
  const profile = plan(db, alex, settings);
  await seedRetirementProfilePerson(db, profile, sam, {
    retirementAge: SAM.retiresAt,
    endAge: 92,
    salaryAnnualIncrease: "0.03",
  });
  yearEnd(db, UNRECORDED_YEAR);
}

/** What the couple's budget app holds: each line's budget a month, and what it spent last year
 *  and this year, January to March (the test clock's month). Dining and Electricity are over in
 *  both years. */
const APP_LINES = [
  { name: "Groceries", budgeted: 600, spent: [1_620, 1_890] },
  { name: "Dining", budgeted: 200, spent: [780, 780] },
  { name: "Electricity", budgeted: 150, spent: [516, 540] },
  { name: "Gifts", budgeted: 100, spent: [186, 186] },
];

/** The couple with YNAB connected and synced today. Its month budgets come from a stand-in
 *  client, so no network call runs. */
export async function coupleWithBudgetApp(db: Db) {
  await couple(db);
  seedAppSetting(db, "active_budget_api", "ynab");
  db.insert(schema.apiConnections)
    .values({
      service: "ynab",
      // The column holds the encrypted envelope under a generic type.
      config: encryptJson({
        accessToken: "made-up",
        budgetId: "made-up",
      }) as never,
    })
    .run();
  const synced = APP_LINES.flatMap(({ name, spent }) =>
    spent.map((amount, i) => ({
      id: `${name}-${i}`,
      accountId: "checking",
      accountName: "Checking",
      date: `${LAST_YEAR + i}-01-05`,
      amount: -amount,
      payeeName: null,
      categoryId: name,
      categoryName: name,
      memo: null,
      cleared: true,
      approved: true,
      deleted: false,
    })),
  );
  db.insert(schema.budgetApiCache)
    .values({
      service: "ynab",
      cacheKey: "transactions",
      data: synced,
      fetchedAt: new Date(),
    })
    .run();
  const client = new YnabClient("made-up", "made-up");
  vi.spyOn(BUDGET_PROVIDERS.ynab, "createClient").mockReturnValue(
    Object.assign(client, {
      getMonthBudgets: async (months: readonly string[]) =>
        months.map((month) => ({
          month,
          categories: APP_LINES.map(({ name, budgeted }) => ({
            id: name,
            name,
            groupName: "Everyday",
            budgeted,
          })),
        })),
    }),
  );
}

/** The couple with last year's taxes recorded and a mortgage on their home. */
export async function coupleWithRecords(db: Db) {
  await couple(db);
  yearEnd(db, LAST_YEAR, LAST_YEAR_TAXES);
  db.insert(schema.mortgageLoans)
    .values({
      name: "Home",
      isActive: true,
      principalAndInterest: "1896.20",
      interestRate: "0.065",
      termYears: 30,
      originalLoanAmount: "300000",
      firstPaymentDate: "2022-01-01",
      propertyValuePurchase: "400000",
    })
    .run();
}

/** The investor's two funds, each all one category, in the 401(k). */
export const INVESTOR_FUNDS = { stocks: 90_000, bonds: 10_000 };
/** The investor's target mix: stocks' share at every age (bonds hold the rest). */
const INVESTOR_STOCK_TARGET = 0.6;

/** An asset class counting `bucket`, and one fund all in it held in `simplefinId`. */
function heldClass(
  db: Db,
  simplefinId: number,
  [name, bucket, value]: [string, "us_equity" | "us_bond", number],
) {
  const classId = db
    .insert(schema.assetClassParams)
    .values({ name, meanReturn: "0.06", stdDev: "0.1", sortOrder: 90 })
    .returning({ id: schema.assetClassParams.id })
    .get().id;
  db.insert(schema.assetClassBuckets)
    .values({ bucket, assetClassId: classId })
    .onConflictDoUpdate({
      target: schema.assetClassBuckets.bucket,
      set: { assetClassId: classId },
    })
    .run();
  const securityId = db
    .insert(schema.securities)
    .values({
      name: `${name} Fund`,
      kind: "mutual_fund",
      institution: "Example Bank",
      sourceDescription: `${name} Fund`,
      factsBasis: "exact",
    })
    .returning({ id: schema.securities.id })
    .get().id;
  db.insert(schema.securityFacts)
    .values({
      securityId,
      source: "sec_nport",
      asOf: "2024-06-30",
      ...(bucket === "us_equity"
        ? { usEquityPct: "1.000000" }
        : { usBondPct: "1.000000" }),
      coverage: "1.000000",
    })
    .run();
  db.insert(schema.holdingObservations)
    .values({
      simplefinAccountId: simplefinId,
      securityId,
      asOf: SNAPSHOT_DATE,
      shares: "100",
      reportedMarketValue: String(value),
      source: "simplefin",
    })
    .run();
  return classId;
}

/** The couple, with its 401(k)'s funds fed and a profile glide path it is off: the asset mix
 *  reading's contract household. */
export async function investor(db: Db) {
  await couple(db);
  const [retirement] = db
    .select({ id: schema.performanceAccounts.id })
    .from(schema.performanceAccounts)
    .orderBy(schema.performanceAccounts.id)
    .limit(1)
    .all();
  const simplefinId = db
    .insert(schema.simplefinAccounts)
    .values({
      externalAccountId: "sf-investor",
      orgName: "Example Bank",
      accountName: "Example 401(k)",
      lastBalance: "0",
      linkedPerformanceAccountId: retirement!.id,
    })
    .returning({ id: schema.simplefinAccounts.id })
    .get().id;
  const stocks = heldClass(db, simplefinId, [
    "Example Stocks",
    "us_equity",
    INVESTOR_FUNDS.stocks,
  ]);
  const bonds = heldClass(db, simplefinId, [
    "Example Bonds",
    "us_bond",
    INVESTOR_FUNDS.bonds,
  ]);
  const mix = {
    [stocks]: INVESTOR_STOCK_TARGET,
    [bonds]: 1 - INVESTOR_STOCK_TARGET,
  };
  // The target: the retirement profile's own Custom glide path, flat across ages.
  const [profile] = db
    .select({ id: schema.retirementProfiles.id })
    .from(schema.retirementProfiles)
    .orderBy(schema.retirementProfiles.id)
    .limit(1)
    .all();
  db.update(schema.retirementProfiles)
    .set({ glidePath: "custom" })
    .where(eq(schema.retirementProfiles.id, profile!.id))
    .run();
  db.insert(schema.retirementProfileGlidePaths)
    .values(
      [20, 90].flatMap((age) =>
        Object.entries(mix).map(([classId, share]) => ({
          profileId: profile!.id,
          age,
          assetClassId: Number(classId),
          allocation: String(share),
        })),
      ),
    )
    .run();
}

/** One earner on Vanguard Dynamic: the stored Spending raise drives nothing. */
export async function single(db: Db) {
  const alex = person(db, ALEX, true);
  seedJob(db, alex, { annualSalary: "110000" });
  filesJointly(db);
  budget(db);
  accounts(db, RETIREMENT_MONEY, PORTFOLIO_MONEY);
  plan(db, alex, { withdrawalStrategy: "vanguard_dynamic" });
}

/** One retired person with no job, on RMD-Based Spending. */
export async function retired(db: Db) {
  const alex = person(db, { name: "Alex", born: "1955-03-01" }, true);
  seedAppSetting(db, SK_TAX_FILING_STATUS, "Single");
  budget(db);
  accounts(db, 1_500_000, PORTFOLIO_MONEY);
  plan(db, alex, { retirementAge: 65, withdrawalStrategy: "rmd_spending" });
}

/** A plan the Projection can't fund: little saved, retiring at 45. */
export async function failing(db: Db) {
  const alex = person(db, ALEX, true);
  seedJob(db, alex, { annualSalary: "60000" });
  filesJointly(db);
  budget(db);
  accounts(db, 20_000, 0);
  plan(db, alex, { retirementAge: 45 });
}

/** People and paychecks; no Retirement settings and no Budget profile. */
export async function notSetUp(db: Db) {
  const alex = person(db, ALEX, true);
  seedJob(db, alex, { annualSalary: "90000" });
  filesJointly(db);
}

export const HOUSEHOLDS = {
  couple,
  coupleWithBudgetApp,
  coupleWithRecords,
  single,
  retired,
  failing,
  notSetUp,
  investor,
};
export type HouseholdName = keyof typeof HOUSEHOLDS;
