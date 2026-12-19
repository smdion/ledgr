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
  seedPerformanceAccount,
  seedSnapshot,
} from "./setup";
import { ROUTERS_ON_POSTGRES } from "./postgres-router-db";
import { assetsRouter } from "@/server/routers/assets";
import { investmentsRouter } from "@/server/routers/investments";
import { netWorthRouter } from "@/server/routers/net-worth";

const createTestCaller = createTestCallerFor({
  assets: assetsRouter,
  investments: investmentsRouter,
  netWorth: netWorthRouter,
});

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

/** Three accounts' 2024 rows ending at $0.10, $0.20 and $0.30; the first is updated twice. */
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
        totalContributions: "0",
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
