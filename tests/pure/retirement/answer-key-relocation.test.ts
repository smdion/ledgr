/**
 * Answer key, HH-46: Relocation's purchases, their cash in their year, and
 * the FI target they raise.
 *
 * The rules, and where they come from (DESIGN § Relocation's purchases):
 * - In its purchase year, retirement money pays the price × the down
 *   payment share and gets the sale proceeds: one net a year.
 * - A loan payment is the monthly amortization payment of the financed part,
 *   P × r(1 + r)^n ÷ ((1 + r)^n − 1) with r the monthly rate and n the months
 *   (the standard fixed-rate loan formula).
 * - The FI target is the yearly spending ÷ the FI rate, in Today's Budget
 *   mode (CALCULATIONS HH-26). Relocation's spending adds the ongoing costs
 *   and the payments of loans still running in the last purchase year.
 * - The card's Monthly Delta and Left Over After Spending are today's
 *   budgets alone, without the purchases' costs ("Loan endings").
 *
 * Every figure is invented, and every expected value is worked by hand.
 */
import { describe, it } from "vitest";
import {
  calculateRelocation,
  precomputePurchases,
  purchasePortfolioImpactForYear,
} from "@/lib/pure/retirement/relocation";
import type { RelocationLargePurchase } from "@/lib/pure/retirement/relocation.types";
import { TODAYS_BUDGET_SPENDING } from "@/lib/pure/net-worth/fi-target";
import { cents } from "../../fixtures/answer-key";

/**
 * A home in 2030: 400,000 at 20% down, so 80,000 cash and 320,000 financed
 * at 6% for 30 years; 600 a month of upkeep; the old home sells for a net
 * 150,000. A car in 2032: 30,000 cash, nothing ongoing.
 */
const PURCHASES: RelocationLargePurchase[] = [
  {
    name: "Home",
    purchasePrice: 400_000,
    downPaymentPercent: 0.2,
    loanRate: 0.06,
    loanTermYears: 30,
    ongoingMonthlyCost: 600,
    saleProceeds: 150_000,
    purchaseYear: 2030,
  },
  { name: "Car", purchasePrice: 30_000, purchaseYear: 2032 },
];

describe("answer key: Relocation's purchases (HH-46)", () => {
  // 2030: −80,000 + 150,000 = +70,000. 2031: nothing bought, 0. 2032: the
  // car's −30,000. 2029: before any purchase, 0.
  it("retirement/HH46-cash [HH-46] each year's net cash: +70,000 in 2030, 0 in 2031, −30,000 in 2032", () => {
    const pcs = precomputePurchases(PURCHASES);
    cents(
      {
        y2029: purchasePortfolioImpactForYear(2029, pcs),
        y2030: purchasePortfolioImpactForYear(2030, pcs),
        y2031: purchasePortfolioImpactForYear(2031, pcs),
        y2032: purchasePortfolioImpactForYear(2032, pcs),
      },
      { y2029: 0, y2030: 70_000, y2031: 0, y2032: -30_000 },
    );
  });

  // Two purchases in one year net together: the home's +70,000 and a
  // 2030 car's −30,000 give +40,000.
  it("retirement/HH46-same-year [HH-46] two purchases in one year are one net: +70,000 − 30,000 = +40,000", () => {
    const sameYear = PURCHASES.map((p) => ({ ...p, purchaseYear: 2030 }));
    cents(
      purchasePortfolioImpactForYear(2030, precomputePurchases(sameYear)),
      40_000,
    );
  });

  // The loan: r = 0.005, n = 360, 320,000 × 0.005 × 1.005^360 ÷ (1.005^360
  // − 1) = 1,918.56 a month. In 2032, the last purchase year, it still runs
  // (2030 to 2059): 1,918.56 + 600 = 2,518.56 a month, 30,222.72 a year.
  // Spending 5,000 a month today and 6,000 after the move, at a 4% FI rate:
  // today 60,000 ÷ 0.04 = 1,500,000; after (72,000 + 30,222.72) ÷ 0.04 =
  // 2,555,568. The move needs 1,055,568 more. Salary 150,000: left over
  // 90,000 ÷ 150,000 = 60% and 78,000 ÷ 150,000 = 52%, 8 points less.
  it("retirement/HH46-fi-target [HH-46] the purchases raise the FI target by 2,518.56 a month: 2,555,568 against 1,500,000", () => {
    const result = calculateRelocation({
      current: { monthlyExpenses: 5_000, combinedSalary: 150_000 },
      relocation: { monthlyExpenses: 6_000, combinedSalary: 150_000 },
      largePurchases: PURCHASES,
      retirementAge: 60,
      withdrawalRate: 0.04,
      fiSpending: TODAYS_BUDGET_SPENDING,
    });
    cents(
      {
        steadyMonthly: result.steadyStateMonthlyFromPurchases,
        currentTarget: result.current.fiTarget ?? NaN,
        relocationTarget: result.relocation.fiTarget ?? NaN,
        added: result.additionalNestEggNeeded,
        annualDelta: result.annualExpenseDelta,
        currentLeftOver: result.current.leftOverRate,
        relocationLeftOver: result.relocation.leftOverRate,
        drop: result.leftOverRateDrop,
      },
      {
        steadyMonthly: 2_518.56,
        currentTarget: 1_500_000,
        relocationTarget: 2_555_568,
        added: 1_055_568,
        annualDelta: 12_000,
        currentLeftOver: 0.6,
        relocationLeftOver: 0.52,
        drop: 0.08,
      },
    );
  });

  // Furniture in 2030: 12,000, all financed at 0% for 1 year, so 12,000 ÷
  // 12 = 1,000 a month, paid in 2030 alone. It is paid off before 2032, the
  // last purchase year, so the steady cost stays 2,518.56 and the FI target
  // 2,555,568.
  it("retirement/HH46-loan-ended [HH-46] a loan paid off before the last purchase year adds nothing to the FI target", () => {
    const result = calculateRelocation({
      current: { monthlyExpenses: 5_000, combinedSalary: 150_000 },
      relocation: { monthlyExpenses: 6_000, combinedSalary: 150_000 },
      largePurchases: [
        ...PURCHASES,
        {
          name: "Furniture",
          purchasePrice: 12_000,
          downPaymentPercent: 0,
          loanRate: 0,
          loanTermYears: 1,
          purchaseYear: 2030,
        },
      ],
      retirementAge: 60,
      withdrawalRate: 0.04,
      fiSpending: TODAYS_BUDGET_SPENDING,
    });
    cents(
      {
        steadyMonthly: result.steadyStateMonthlyFromPurchases,
        relocationTarget: result.relocation.fiTarget ?? NaN,
      },
      { steadyMonthly: 2_518.56, relocationTarget: 2_555_568 },
    );
  });
});
