/**
 * Answer key, what a strategy has the household spend in a retirement year.
 * Worked by hand from the rule, never read from `src/`. An invented
 * retiree: $24,000 of Social Security, and $6,000 of tax on the withdrawal.
 *
 * The rule: a strategy that sizes the withdrawal from the balance spends
 * what that withdrawal leaves after tax, plus Social Security. Any other
 * strategy spends the year's planned amount. That holds with gross-up off
 * too, when the withdrawal comes out short of the plan by its own tax.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  deliveredSpending,
  strategySpending,
} from "@/lib/pure/retirement/strategy-spending";

describe("answer key: a strategy's spending", () => {
  it("ret/SIM11-sized [SIM-11] a withdrawal sized from the balance: after tax, plus Social Security", () => {
    // 4% of 1,250,000 = 50,000. 50,000 − 6,000 + 24,000 = 68,000, whatever
    // the 72,000 budget says.
    const year = {
      withdrawalSized: true,
      spending: 68_000,
      projectedExpenses: 72_000,
    };
    cents(strategySpending(year), 68_000);
    cents(deliveredSpending(year), 68_000);
  });

  it("ret/SIM11-planned [SIM-11] a planned year with gross-up off spends the plan, not the plan less tax", () => {
    // 72,000 planned − 24,000 = 48,000 withdrawn. The tax comes out of it:
    // 48,000 − 6,000 + 24,000 = 66,000 in hand. The strategy's amount is
    // still 72,000.
    const year = {
      withdrawalSized: false,
      spending: 66_000,
      projectedExpenses: 72_000,
    };
    cents(strategySpending(year), 72_000);
    // A real shortfall of 9,000 delivers 72,000 − 9,000 = 63,000.
    cents(deliveredSpending({ ...year, netUnmetNeed: 9_000 }), 63_000);
  });
});
