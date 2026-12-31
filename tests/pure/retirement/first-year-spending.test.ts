/**
 * The first retirement year's spending beside its Retirement budget, each a rate a year. The
 * household is retired since 2013, budget 40,000, a 1,000,000 Traditional IRA, as of Mar 7 2026
 * (10/12 of the year left), so its first spending year is a part year.
 */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { firstYearSpending } from "@/lib/pure/retirement/first-year-spending";
import { acct, household } from "../fixtures/two-person-household";

const years = calculateProjection(
  household([acct("Traditional IRA", "ira", 1_000_000, 1)], {
    decumulationAnnualExpenses: 40_000,
  }),
).projectionByYear;

describe("firstYearSpending", () => {
  it("a part year's spending and budget read as a full year's", () => {
    const first = firstYearSpending(years)!;
    expect(first.year).toBe(2026);
    // The row holds 10/12 of 40,000 to the cent, so the full year is within a few cents.
    expect(first.budget).toBeCloseTo(40_000, 1);
    expect(first.spending).toBeCloseTo(40_000, 1);
    expect(first.fromBalance).toBe(false);
  });

  it("a strategy sized from the balance reads its own amount beside the budget", () => {
    const [row] = years;
    if (row?.phase !== "decumulation") throw new Error("starts retired");
    expect(
      firstYearSpending([
        {
          ...row,
          proRateFraction: 0.5,
          withdrawalSized: true,
          amountFromBalance: true,
          projectedExpenses: 30_000,
          spending: 27_000,
          budgetOnlyExpenses: 20_000,
        },
      ]),
    ).toEqual({
      year: 2026,
      spending: 54_000,
      budget: 40_000,
      fromBalance: true,
    });
  });

  it("is null when no year of the plan spends", () => {
    expect(firstYearSpending([])).toBeNull();
  });
});
