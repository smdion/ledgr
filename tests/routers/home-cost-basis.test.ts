/**
 * The house's cost basis is its purchase price plus every home improvement
 * dated in or before the as-of year (CALCULATIONS HH-23), on Net Worth's
 * summary, its comparison and the live year-end row alike.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  createTestCallerFor,
  seedPerformanceAccount,
  seedSnapshot,
  TEST_NOW,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { netWorthRouter } from "@/server/routers/net-worth";

const createTestCaller = createTestCallerFor({ netWorth: netWorthRouter });
const asOfYear = TEST_NOW.getFullYear();

describe("home improvements in cost basis, none dated this year", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    ctx.db
      .insert(schema.mortgageLoans)
      .values({
        name: "Home loan",
        isActive: true,
        principalAndInterest: "1500.00",
        interestRate: "0.05",
        termYears: 30,
        originalLoanAmount: "300000",
        firstPaymentDate: "2020-01-01",
      })
      .run();
    ctx.db
      .insert(schema.homes)
      .values({ purchasePrice: "400000", estimatedValue: "500000" })
      .run();
    // Invented items: two in past years, one after the as-of year.
    ctx.db
      .insert(schema.homeImprovementItems)
      .values([
        { year: asOfYear - 3, description: "Roof", cost: "15000" },
        { year: asOfYear - 2, description: "Deck", cost: "5000" },
        { year: asOfYear + 1, description: "Planned porch", cost: "9000" },
      ])
      .run();
    // A snapshot this year, so today's year-end row exists.
    const account = seedPerformanceAccount(ctx.db, {
      accountLabel: "Retirement",
      institution: "Example Bank",
      accountType: "401k",
    });
    seedSnapshot(ctx.db, `${asOfYear}-02-01`, [
      { performanceAccountId: account, amount: "90000" },
    ]);
    clearSharedBuilds();
  });

  afterAll(() => ctx.cleanup());

  it("the summary's cost-basis home value counts the past years' items", async () => {
    const summary = await ctx.caller.netWorth.computeSummary();
    expect(summary.result?.homeValueConservative).toBe(420_000);
  });

  it("the live year-end row's cost basis counts them too", async () => {
    const { years } = await ctx.caller.netWorth.listHistory({});
    const live = years.find((y) => y.isCurrent);
    expect(live?.houseValueCostBasis).toBe(420_000);
  });

  it("the comparison's cost-basis home value counts them up to each date", async () => {
    ctx.db
      .insert(schema.netWorthAnnual)
      .values({
        yearEndDate: `${asOfYear - 3}-12-31`,
        houseValue: "450000",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    const comparison = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${asOfYear - 1}-01-01`,
      useMarketValue: false,
    });
    expect(comparison.from.homeValue).toBe(415_000);
    expect(comparison.to.homeValue).toBe(420_000);
  });
});

describe.each([
  { valued: "an estimate of $0", purchase: "400000", estimated: "0" },
  { valued: "no estimate and a $0 price", purchase: "0", estimated: null },
])("a home valued at $0 ($valued) counts no home at cost basis", (home) => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;

  beforeAll(async () => {
    ctx = await createTestCaller();
    ctx.db
      .insert(schema.mortgageLoans)
      .values({
        name: "Home loan",
        isActive: true,
        principalAndInterest: "1500.00",
        interestRate: "0.05",
        termYears: 30,
        originalLoanAmount: "300000",
        firstPaymentDate: "2020-01-01",
      })
      .run();
    ctx.db
      .insert(schema.homes)
      .values({ purchasePrice: home.purchase, estimatedValue: home.estimated })
      .run();
    ctx.db
      .insert(schema.homeImprovementItems)
      .values([{ year: asOfYear - 2, description: "Deck", cost: "5000" }])
      .run();
    const account = seedPerformanceAccount(ctx.db, {
      accountLabel: "Retirement",
      institution: "Example Bank",
      accountType: "401k",
    });
    seedSnapshot(ctx.db, `${asOfYear}-02-01`, [
      { performanceAccountId: account, amount: "90000" },
    ]);
    clearSharedBuilds();
  });

  afterAll(() => ctx.cleanup());

  it("the live year-end row and the comparison both read $0", async () => {
    const { years } = await ctx.caller.netWorth.listHistory({});
    expect(years.find((y) => y.isCurrent)?.houseValueCostBasis).toBe(0);
    const comparison = await ctx.caller.netWorth.computeComparison({
      dateFrom: `${asOfYear - 1}-01-01`,
      useMarketValue: false,
    });
    expect(comparison.to.homeValue).toBe(0);
  });
});
