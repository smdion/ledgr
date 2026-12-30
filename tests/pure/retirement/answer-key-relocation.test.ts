/**
 * Answer key, HH-46: Relocation's purchases, their cash in their year, and
 * the FI target they raise.
 *
 * The rules, and where they come from (DESIGN § Relocation's purchases):
 * - In its purchase year, retirement money pays the price × the down
 *   payment share and gets the sale proceeds: one net a year.
 * - A loan payment is the monthly amortization payment of the financed part,
 *   P × r(1 + r)^n ÷ ((1 + r)^n − 1) with r the monthly rate and n the months
 *   (the standard fixed-rate loan formula), for the loan's term.
 * - The FI target is the yearly spending ÷ the FI rate, in Today's Budget
 *   mode (CALCULATIONS HH-26). Relocation's spending adds the ongoing costs.
 *   Loan payments end, so they aren't in it.
 *
 * Every figure is invented, and every expected value is worked by hand.
 */
import { describe, it } from "vitest";
import {
  ongoingMonthlyCost,
  precomputePurchases,
  purchaseMonthlyForYear,
  purchasePortfolioImpactForYear,
} from "@/lib/pure/retirement/relocation";
import type { RelocationLargePurchase } from "@/lib/pure/retirement/relocation.types";
import {
  relocationFiTargets,
  TODAYS_BUDGET_SPENDING,
} from "@/lib/pure/net-worth/fi-target";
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

/** A five-year loan: 60,000 at 0%, so 60,000 ÷ 60 = 1,000 a month, 2032 to 2036. */
const FIVE_YEAR_LOAN: RelocationLargePurchase = {
  name: "Furniture",
  purchasePrice: 60_000,
  downPaymentPercent: 0,
  loanRate: 0,
  loanTermYears: 5,
  purchaseYear: 2032,
};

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

  // Spending 5,000 a month today and 6,000 after the move, at a 4% FI rate:
  // today 60,000 ÷ 0.04 = 1,500,000. The home's 600 a month of upkeep is for
  // good, so (72,000 + 7,200) ÷ 0.04 = 1,980,000. Neither the 30-year loan nor
  // the five-year one changes that.
  it.each([
    ["the home and the car", PURCHASES],
    ["with a five-year loan too", [...PURCHASES, FIVE_YEAR_LOAN]],
  ])(
    "retirement/HH46-fi-target [HH-46] the upkeep raises the FI target, the loans don't: 1,980,000 against 1,500,000 (%s)",
    (_name, purchases) => {
      const upkeep = ongoingMonthlyCost(precomputePurchases(purchases));
      const targets = relocationFiTargets(
        { current: 60_000, relocation: 72_000 + upkeep * 12 },
        TODAYS_BUDGET_SPENDING,
        0.04,
      );
      cents(
        {
          upkeep,
          current: targets.current ?? NaN,
          relocation: targets.relocation ?? NaN,
        },
        { upkeep: 600, current: 1_500_000, relocation: 1_980_000 },
      );
    },
  );

  // The loans still cost money in the years they are paid. The home's: r =
  // 0.005, n = 360, 320,000 × 0.005 × 1.005^360 ÷ (1.005^360 − 1) = 1,918.56 a
  // month, so 1,918.56 + 600 = 2,518.56 from 2030. The five-year loan adds
  // 1,000 a month in 2032 to 2036 and nothing in 2037.
  it("retirement/HH46-loan-years [HH-46] each loan is paid in its own years: 2,518.56 in 2031, 3,518.56 to 2036, 2,518.56 in 2037", () => {
    const pcs = precomputePurchases([...PURCHASES, FIVE_YEAR_LOAN]);
    cents(
      {
        y2031: purchaseMonthlyForYear(2031, pcs, 1),
        y2032: purchaseMonthlyForYear(2032, pcs, 1),
        y2036: purchaseMonthlyForYear(2036, pcs, 1),
        y2037: purchaseMonthlyForYear(2037, pcs, 1),
      },
      { y2031: 2_518.56, y2032: 3_518.56, y2036: 3_518.56, y2037: 2_518.56 },
    );
  });
});
