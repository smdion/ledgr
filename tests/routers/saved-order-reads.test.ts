/**
 * Reads whose rows are listed by first appearance or added as floats take
 * saved (id) order on either database. Each case saves rows, then updates
 * the first one twice on an indexed column, so PostgreSQL's new version of
 * it sits after the others; on SQLite a read with no ORDER BY comes back
 * reversed (as in snapshot-row-order.test.ts). Invented rows only.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import {
  adminSession,
  createTestCallerFor,
  seedBudgetProfile,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSalaryProfile,
  seedSnapshot,
} from "./setup";
import { ROUTERS_ON_POSTGRES } from "./postgres-router-db";
import { assetsRouter } from "@/server/routers/assets";
import { budgetRouter } from "@/server/routers/budget";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { investmentsRouter } from "@/server/routers/investments";
import { netWorthRouter } from "@/server/routers/net-worth";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";
import { syncRouter } from "@/server/routers/sync";

const createTestCaller = createTestCallerFor({
  assets: assetsRouter,
  budget: budgetRouter,
  contributionProfile: contributionProfileRouter,
  investments: investmentsRouter,
  netWorth: netWorthRouter,
  salaryProfile: salaryProfileRouter,
  sync: syncRouter,
});

/** A budget app cache holding only its accounts list. */
vi.mock("@/lib/budget-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/budget-api")>()),
  cacheGet: async (_db: unknown, _service: unknown, key: string) =>
    key === "accounts" ? { data: [], fetchedAt: new Date() } : null,
}));

vi.mock("@/server/services/investments/market-prices", () => ({
  readLatestMarketCloses: vi.fn(async () => new Map()),
  readBenchmarkMonthlyPrices: vi.fn(async () => new Map()),
}));

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
let t: Ctx;

beforeEach(async () => {
  t = await createTestCaller(adminSession);
});
afterEach(() => t.cleanup());

const unorderedReadsReversed = () => {
  if (!ROUTERS_ON_POSTGRES)
    t.sqlite.exec("PRAGMA reverse_unordered_selects = ON");
};

/** Boat saved first, then Art, both in 2025; Boat is then updated twice. */
function seedOtherAssets() {
  const ids = ["Invented Boat", "Invented Art"].map(
    (name) =>
      t.db
        .insert(schema.otherAssetItems)
        .values({ name, year: 2025, value: "100" })
        .returning({ id: schema.otherAssetItems.id })
        .get().id,
  );
  for (const year of [2024, 2025])
    t.db
      .update(schema.otherAssetItems)
      .set({ year })
      .where(eq(schema.otherAssetItems.id, ids[0]!))
      .run();
  unorderedReadsReversed();
}

const SAVED_ORDER = ["Invented Boat", "Invented Art"];

describe("reads in saved order on either database", () => {
  it("Net Worth lists the other-asset items in saved order", async () => {
    seedOtherAssets();
    const { otherAssetItems } = await t.caller.netWorth.computeSummary();
    expect(otherAssetItems.map((i) => i.name)).toEqual(SAVED_ORDER);
  });

  it("the asset summary lists a year's other-asset items in saved order", async () => {
    seedOtherAssets();
    const { current } = await t.caller.assets.computeSummary({});
    expect(current.otherAssetItems.map((i) => i.name)).toEqual(SAVED_ORDER);
  });

  it("the year-end history adds a year's rows in saved order", async () => {
    t.db
      .insert(schema.netWorthAnnual)
      .values({
        yearEndDate: "2024-12-31",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    seedAccountRows();
    const { years } = await t.caller.netWorth.computeDetailedHistory();
    expect(years.find((y) => y.year === 2024)?.portfolioTotal).toBe(
      0.1 + 0.2 + 0.3,
    );
  });

  it("every Net Worth figure reads the same home when two loans are active", async () => {
    const loans = ["400000", "900000"].map(
      (propertyValuePurchase, index) =>
        t.db
          .insert(schema.mortgageLoans)
          .values({
            name: `Invented loan ${index}`,
            isActive: true,
            principalAndInterest: "1000",
            interestRate: "0",
            termYears: 30,
            originalLoanAmount: "360000",
            firstPaymentDate: "2024-01-01",
            propertyValuePurchase,
          })
          .returning({ id: schema.mortgageLoans.id })
          .get().id,
    );
    for (const isActive of [false, true])
      t.db
        .update(schema.mortgageLoans)
        .set({ isActive })
        .where(eq(schema.mortgageLoans.id, loans[0]!))
        .run();
    seedSnapshot(t.db);
    unorderedReadsReversed();
    const { netWorth, assets } = t.caller;
    const history = await netWorth.computeDetailedHistory();
    const compared = await netWorth.computeComparison({
      dateFrom: "2024-06-01",
    });
    expect([
      history.years.at(-1)?.houseValue,
      (await netWorth.computeSummary()).homeValueEstimated,
      compared.to.homeValue,
      (await assets.computeSummary({})).current.houseValue,
    ]).toEqual([400_000, 400_000, 400_000, 400_000]);
  });

  it("the comparison adds home improvements in saved order", async () => {
    t.db
      .insert(schema.mortgageLoans)
      .values({
        name: "Invented loan",
        isActive: true,
        principalAndInterest: "1000",
        interestRate: "0",
        termYears: 30,
        originalLoanAmount: "1000",
        firstPaymentDate: "2024-01-01",
        propertyValuePurchase: "0",
        propertyValueEstimated: "1000",
      })
      .run();
    const ids = ["0.1", "0.2", "0.3"].map(
      (cost) =>
        t.db
          .insert(schema.homeImprovementItems)
          .values({ year: 2024, description: "Invented", cost })
          .returning({ id: schema.homeImprovementItems.id })
          .get().id,
    );
    for (const year of [2023, 2024])
      t.db
        .update(schema.homeImprovementItems)
        .set({ year })
        .where(eq(schema.homeImprovementItems.id, ids[0]!))
        .run();
    unorderedReadsReversed();
    const { to } = await t.caller.netWorth.computeComparison({
      dateFrom: "2024-06-01",
      useMarketValue: false,
    });
    expect(to.homeValue).toBe(0.1 + 0.2 + 0.3);
  });

  it("the investment comparison adds a year's rows in saved order", async () => {
    seedAccountRows();
    const { years } = await t.caller.investments.computeComparison({
      fromYear: 2024,
    });
    expect(years[0]?.end).toBe(0.1 + 0.2 + 0.3);
  });
});

/** Two people, jobs, other-pay lines, accounts, deductions and budgets; the first of each is
 *  updated twice. */
async function seedPickLists() {
  const people = [
    await seedPerson(t.db, "Alex"),
    await seedPerson(t.db, "Sam"),
  ];
  const jobs = ["First Employer", "Second Employer"].map((employerName) =>
    seedJob(t.db, people[0]!, { employerName }),
  );
  const jobId = jobs[0]!;
  const earnings = ["Stipend", "Allowance"].map(
    (earningName) =>
      t.db
        .insert(schema.paycheckEarnings)
        .values({ jobId, earningName })
        .returning({ id: schema.paycheckEarnings.id })
        .get().id,
  );
  const deductions = ["Dental", "Vision"].map(
    (deductionName) =>
      t.db
        .insert(schema.paycheckDeductions)
        .values({ jobId, deductionName, isPretax: true })
        .returning({ id: schema.paycheckDeductions.id })
        .get().id,
  );
  const accounts = ["ira", "brokerage"].map((accountType) =>
    seedContributionAccount(t.db, {
      accountType: accountType as "ira",
      personId: people[0]!,
    }),
  );
  const budgets = [
    await seedBudgetProfile(t.db, "Today"),
    await seedBudgetProfile(t.db, "Retired", false),
  ];
  t.db
    .insert(schema.retirementProfiles)
    .values({
      name: "Invented",
      retirementBudgetProfileId: budgets[1]!,
      growthChoice: "default",
    })
    .run();
  const salaryProfileId = seedSalaryProfile(t.db, { name: "Invented" });
  const contributionProfileId = seedContributionProfile(t.db);
  for (const table of [
    "people",
    "jobs",
    "paycheck_earnings",
    "paycheck_deductions",
    "contribution_accounts",
    "budget_profiles",
  ])
    for (let pass = 0; pass < 2; pass++)
      t.sqlite.exec(
        `UPDATE ${table} SET id = id WHERE id = (SELECT min(id) FROM ${table})`,
      );
  unorderedReadsReversed();
  return {
    people,
    jobs,
    earnings,
    deductions,
    accounts,
    budgets,
    salaryProfileId,
    contributionProfileId,
  };
}

describe("the profile and link lists keep saved order after an edit", () => {
  it("a Salary Profile lists its people, jobs and other-pay lines", async () => {
    const seeded = await seedPickLists();
    const detail = await t.caller.salaryProfile.getById({
      id: seeded.salaryProfileId,
    });
    const rows = detail!.salaryDetails;
    const options = rows.find(
      (r) => r.personId === seeded.people[0],
    )!.jobOptions;
    const withLines = options.find((o) => o.id === seeded.jobs[0])!;
    expect({
      people: rows.map((r) => r.personId),
      jobs: options.map((o) => o.id),
      earnings: withLines.earningRows.map((e) => e.id),
    }).toEqual({
      people: seeded.people,
      // Two jobs with one start date: the last one saved comes first.
      jobs: seeded.jobs.toReversed(),
      earnings: seeded.earnings,
    });
  });

  it("a Contribution Profile lists its accounts and deductions", async () => {
    const seeded = await seedPickLists();
    const detail = await t.caller.contributionProfile.getById({
      id: seeded.contributionProfileId,
    });
    expect({
      accounts: detail!.accountDetails.map((a) => a.id),
      deductions: detail!.deductionDetails.map((d) => d.id),
    }).toEqual({ accounts: seeded.accounts, deductions: seeded.deductions });
  });

  it("the integrations preview and the link pickers list their choices", async () => {
    const { accounts, budgets } = await seedPickLists();
    // Saved with no balance, to be linked: a pull gives it one.
    t.db
      .insert(schema.debts)
      .values({
        name: "Invented loan",
        kind: "personal_loan",
        balance: "0",
        balanceAsOf: "2026-01-31",
      })
      .run();
    t.sqlite.exec(
      "INSERT INTO api_connections (service, config) VALUES ('ynab', '{}')",
    );
    const preview = await t.caller.sync.getPreview({ service: "ynab" });
    if (!preview.synced) throw new Error("expected synced:true");
    const { budget } = t.caller;
    const payments = await budget.listMortgageItemChoices({ loanId: 1 });
    const toLink = await budget.listContributionAccountsForLinking();
    expect({
      preview: preview.profile.availableProfiles.map((p) => p.id),
      debts: preview.portfolio.debtAccounts.map((d) => d.label),
      payments: payments.budgets.map((b) => b.budgetProfileId),
      toLink: toLink.map((a) => a.id),
    }).toEqual({
      preview: budgets,
      debts: ["Invented loan"],
      payments: budgets,
      toLink: accounts,
    });
  });
});

/** Three accounts' 2024 rows, opened that year with $0.10, $0.20 and $0.30 paid in; the first is
 *  updated twice. */
function seedAccountRows() {
  const ids = ["0.1", "0.2", "0.3"].map((endingBalance, index) => {
    const accountLabel = `Invented ${index}`;
    const performanceAccountId = seedPerformanceAccount(t.db, { accountLabel });
    return t.db
      .insert(schema.accountPerformance)
      .values({
        year: 2024,
        performanceAccountId,
        institution: "Fidelity",
        accountLabel,
        beginningBalance: "0",
        totalContributions: endingBalance,
        yearlyGainLoss: "0",
        endingBalance,
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .returning({ id: schema.accountPerformance.id })
      .get().id;
  });
  for (const year of [2023, 2024])
    t.db
      .update(schema.accountPerformance)
      .set({ year })
      .where(eq(schema.accountPerformance.id, ids[0]!))
      .run();
  unorderedReadsReversed();
}
