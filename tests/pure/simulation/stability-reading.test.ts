/**
 * The spending-stability reading the Simulation and the stability chart share: the retirement
 * years that spend, each figure a rate a year (UD-01). The household is retired since 2013, need
 * 40,000, a 1,000,000 Traditional IRA, as of Mar 7 2026 (10/12 of the year left).
 */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { NO_EXPENSE } from "@/lib/pure/engine/one-time-expenses";
import { yearlyRate } from "@/lib/pure/retirement/yearly-rate";
import {
  stabilityReading,
  yearRatio,
} from "@/lib/pure/simulation/stability-reading";
import { deliveredSpending } from "@/lib/pure/retirement/strategy-spending";
import { acct, household } from "../fixtures/two-person-household";

const share = 10 / 12;
const run = (asOfDate?: Date) =>
  calculateProjection(
    household([acct("Traditional IRA", "ira", 1_000_000, 1)], {
      decumulationAnnualExpenses: 40_000,
      ...(asOfDate ? { asOfDate } : {}),
    }),
  );

it("a year with no budget reads 1: it asked nothing, and got it", () => {
  expect(yearRatio(0, 0)).toBe(1);
  expect(yearRatio(30_000, 40_000)).toBe(0.75);
});

describe("stabilityReading", () => {
  it("year 0's spending and budget are its part year's over its share", () => {
    const [first] = stabilityReading(run().projectionByYear);
    expect(first!.row.year).toBe(2026);
    expect(first!.spending).toBeCloseTo(
      deliveredSpending(first!.row) / share,
      6,
    );
    expect(first!.budget).toBeCloseTo(first!.row.budgetOnlyExpenses / share, 6);
  });

  it("a whole year reads as it is", () => {
    const [, second] = stabilityReading(run().projectionByYear);
    expect(second!.spending).toBe(deliveredSpending(second!.row));
    expect(second!.budget).toBe(second!.row.budgetOnlyExpenses);
  });

  it("the year the money runs out reads what it delivered: its need less what went unmet", () => {
    const short = calculateProjection(
      household([acct("Traditional IRA", "ira", 100_000, 1)], {
        decumulationAnnualExpenses: 40_000,
      }),
    );
    const readings = stabilityReading(short.projectionByYear);
    const runsOut = readings.find((r) => r.row.unmetNeedMaterial === true);
    expect(runsOut).toBeDefined();
    const row = runsOut!.row;
    expect(runsOut!.spending).toBeCloseTo(
      yearlyRate(
        row.projectedExpenses - row.netUnmetNeed!,
        row.proRateFraction,
      ),
      6,
    );
    expect(runsOut!.spending).toBeLessThan(runsOut!.budget);
  });

  it("with gross-up off, a short year's delivered spending leaves out the tax it owes by design", () => {
    const input = household([acct("Traditional IRA", "ira", 100_000, 1)], {
      decumulationAnnualExpenses: 40_000,
    });
    input.decumulationDefaults.distributionTaxRates.grossUpForTaxes = false;
    const readings = stabilityReading(
      calculateProjection(input).projectionByYear,
    );
    const short = readings.find((r) => r.row.unmetNeedMaterial === true)!;
    const { row } = short;
    expect(row.netUnmetNeed!).toBeLessThan(row.unmetNeed!);
    expect(short.spending).toBeCloseTo(
      yearlyRate(
        row.projectedExpenses - row.netUnmetNeed!,
        row.proRateFraction,
      ),
      6,
    );
  });

  it("a year short only of its one-time expense is funded: its spending was met", () => {
    const row = run().projectionByYear[1]!;
    const oneTimeExpense = { ...NO_EXPENSE, need: 5_000, unmetNeed: 5_000 };
    const short = { ...row, unmetNeedMaterial: true, oneTimeExpense };
    const alone = { ...oneTimeExpense, aloneUnmet: true as const };
    const [both, onlyExpense] = stabilityReading([
      short,
      { ...short, oneTimeExpense: alone },
    ]);
    expect(both!.unfunded).toBe(true);
    expect(onlyExpense!.unfunded).toBe(false);
  });

  it("a December year 0 has no share and isn't read: the first reading is 2027", () => {
    const [first] = stabilityReading(
      run(new Date(2026, 11, 20)).projectionByYear,
    );
    expect(first!.row.year).toBe(2027);
  });
});
