/**
 * Answer key, the household's total compensation: what the high-income line
 * is judged on, so whether the savings rate leaves the employer match out.
 * Worked by hand from the rule, never read from `src/`. Invented pay only.
 *
 * The rule: add up each person's total compensation. A person with none
 * known counts their salary, and a person with neither counts $0. A total
 * compensation of $0 is known, so it stays $0.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  householdTotalCompensation,
  isHighIncomeHousehold,
} from "@/lib/pure/contributions/savings-rate";

describe("answer key: household total compensation", () => {
  it("contrib/LIM26-pay [LIM-26] total compensation, else salary, else nothing", () => {
    // Alex: 90,000 salary + 12,500 bonus = 102,500 in all, not 90,000.
    // Sam: only a 47,250 salary is known. Robin has no pay.
    // 102,500 + 47,250 + 0 = 149,750.
    const household = [
      { totalCompensation: 102_500, salary: 90_000 },
      { totalCompensation: null, salary: 47_250 },
      { totalCompensation: null, salary: null },
    ];
    cents(householdTotalCompensation(household), 149_750);
    cents(householdTotalCompensation([]), 0);
  });

  it("contrib/LIM26-zero [LIM-26] a known $0 isn't replaced by the salary", () => {
    // 0 + 60,000 = 60,000, not 40,000 + 60,000.
    cents(
      householdTotalCompensation([
        { totalCompensation: 0, salary: 40_000 },
        { totalCompensation: 60_000, salary: 55_000 },
      ]),
      60_000,
    );
  });

  it("contrib/LIM26-line [LIM-26] two people reach the line together, at exactly the line", () => {
    // 102,500 + 97,500 = 200,000. Neither reaches 200,000 alone.
    const pay = householdTotalCompensation([
      { totalCompensation: 102_500, salary: 90_000 },
      { totalCompensation: 97_500, salary: 97_500 },
    ]);
    expect(isHighIncomeHousehold(pay, 200_000)).toBe(true);
    expect(isHighIncomeHousehold(pay, 200_001)).toBe(false);
  });
});
