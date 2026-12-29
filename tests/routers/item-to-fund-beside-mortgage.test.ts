/**
 * Answer key: "→ Fund" on a Retirement budget that also pays a mortgage, for someone already
 * retired. Three rules meet. A line that becomes a fund leaves the Retirement budget by its own
 * amount. A linked mortgage payment stays the same in dollars while the rest rises with inflation.
 * A plan that starts retired has a first-year rate, over its opening money. Worked by hand, never
 * read from `src/`. Invented household only.
 *
 * Kit is 67 and retired, with $1,560,000 in a Traditional IRA and no Social Security. The budget is
 * $1,500 a month for the mortgage, $3,500 for everything else and $200 for Car repairs. Inflation
 * is 3%.
 *
 * - Before: 62,400 the first year, 62,400 ÷ 1,560,000 = 4.00%. The next: 18,000 + 44,400 × 1.03 =
 *   63,732.
 * - The question says the Retirement budget loses 200 × 12 = 2,400 a year.
 * - After: 60,000, 60,000 ÷ 1,560,000 = 3.846%. The next: 18,000 + 42,000 × 1.03 = 61,260.
 */
import "./setup-mocks";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { calculateProjection } from "@/lib/pure/engine";
import { yearOneRate } from "@/lib/pure/retirement/year-one-rate";
import { savingsRouter } from "@/server/routers/savings";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";
import { cents } from "../fixtures/answer-key";
import { seedGrowthRates } from "../helpers/growth-seed";
import { withCaller } from "../helpers/with-caller";
import {
  createTestCallerFor,
  seedBudgetItem,
  seedBudgetProfile,
  seedFirstProfileWithRaise,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";

const createTestCaller = createTestCallerFor({ savings: savingsRouter });

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

it("the plan drops by what the question said, and the mortgage payment stays flat", () =>
  withCaller(createTestCaller, async ({ db, rawDb, caller }) => {
    const personId = await seedPerson(db, "Kit", "1958-06-15");
    db.insert(schema.retirementSettings)
      .values({
        personId,
        returnAfterRetirement: "0.04",
        annualInflation: "0.03",
        filingStatus: "Single",
      })
      .run();
    seedFirstProfileWithRaise(db, "0", {
      retirementAge: 62,
      endAge: 95,
      socialSecurityPia: "0",
      ssStartAge: 70,
    });
    seedGrowthRates(db, [{ age: 0, rate: 0.05 }]);
    const ira = seedPerformanceAccount(db, {
      accountType: "ira",
      ownerPersonId: personId,
      accountLabel: "Example IRA",
    });
    seedSnapshot(db, "2026-01-01", [
      {
        performanceAccountId: ira,
        amount: "1560000",
        taxType: "preTax",
        accountType: "ira",
        ownerPersonId: personId,
      },
    ]);
    const loan = db
      .insert(schema.mortgageLoans)
      .values({
        name: "Example mortgage",
        isActive: true,
        principalAndInterest: "1500",
        interestRate: "0.04",
        termYears: 30,
        originalLoanAmount: "314000",
        firstPaymentDate: "2020-01-01",
        propertyValuePurchase: "400000",
      })
      .returning({ id: schema.mortgageLoans.id })
      .get();
    const budget = await seedBudgetProfile(db, "Household", true);
    seedBudgetItem(db, budget, {
      subcategory: "Mortgage",
      amounts: [1_500],
      mortgageLoanId: loan.id,
    });
    seedBudgetItem(db, budget, {
      subcategory: "Everything else",
      amounts: [3_500],
    });
    const budgetItemId = seedBudgetItem(db, budget, {
      subcategory: "Car repairs",
      amounts: [200],
    });

    const plan = async () => {
      const data = await fetchRetirementData(rawDb, {});
      const payload = (await buildEnginePayload(rawDb, data, {
        asOf: new Date(),
      }))!;
      const run = calculateProjection({
        ...payload.baseEngineInput,
        decumulationDefaults: buildDecumulationDefaults(
          { ...payload.settings, fiRate: payload.fiRate },
          { withdrawalTaxPreference: {} },
          payload.distributionTaxRates,
        ),
        accumulationOverrides: [],
        decumulationOverrides: [],
      });
      const [first, second] = run.projectionByYear;
      return {
        first: first!.projectedExpenses,
        second: second!.projectedExpenses,
        rate: yearOneRate(run),
      };
    };

    const before = await plan();
    cents(
      { first: before.first, second: before.second },
      { first: 62_400, second: 63_732 },
    );
    expect(before.rate).toBeCloseTo(0.04, 5);

    const { retirementLoss } = await caller.savings.computeItemToFund({
      budgetItemId,
    });
    expect(retirementLoss).toBe(2_400);
    await caller.savings.convertBudgetItemToGoal({
      budgetItemId,
      goalName: "Car repairs",
    });

    const after = await plan();
    cents(
      { first: after.first, second: after.second },
      { first: 60_000, second: 61_260 },
    );
    expect(after.rate).toBeCloseTo(60_000 / 1_560_000, 5);
  }));
