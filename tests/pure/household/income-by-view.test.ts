/** Which of a year's jobs each of the header's views counts. Worked by hand. */
import { describe, expect, it } from "vitest";
import {
  householdIncomeByView,
  incomeByView,
  type JobPayYear,
} from "@/lib/pure/household/income-by-view";

/** A job with this year's pay and take-home, `bonus` of each in it, and what it has paid so far. */
const job = (
  year: { gross: number; net: number; bonus?: number },
  soFar: { gross: number; net: number },
  isCurrent: boolean,
): JobPayYear => {
  const bonus = year.bonus ?? 0;
  return {
    earnings: {
      gross: year.gross,
      netRegular: year.net - bonus,
      bonus,
      netBonus: bonus,
      salary: year.gross - bonus,
      otherCashPay: 0,
      imputedIncome: 0,
      federalWages: 0,
      preTaxFederal: 0,
      ficaWages: 0,
      federalWithheld: 0,
      hsaOutsidePayroll: 0,
    },
    soFar: { ...soFar, bonusGross: 0, bonusNet: 0 },
    isCurrent,
  };
};
const income = (gross: number, net: number, bonus = 0) => ({
  gross,
  net,
  bonusGross: bonus,
  bonusNet: bonus,
});

// $80,000 a year to June 30, then $100,000 from July 1; four months of the second paid.
const left = job(
  { gross: 40_000, net: 29_000 },
  { gross: 40_000, net: 29_000 },
  false,
);
const held = job(
  { gross: 52_000, net: 38_000, bonus: 2_000 },
  { gross: 33_000, net: 24_000 },
  true,
);

describe("incomeByView", () => {
  it("Projected: the job held today; Year-end: both; Year to date: what both have paid", () => {
    expect(incomeByView([held, left])).toEqual({
      projected: income(52_000, 38_000, 2_000),
      blended: income(92_000, 67_000, 2_000),
      ytd: income(73_000, 53_000),
    });
  });

  it("with no job held today, Projected is $0", () => {
    expect(incomeByView([left]).projected).toEqual(income(0, 0));
  });

  it("the household's is its people's added up, view by view", () => {
    const sam = incomeByView([held, left]);
    const kim = incomeByView([
      job({ gross: 60_000, net: 45_000 }, { gross: 50_000, net: 37_500 }, true),
    ]);
    expect(householdIncomeByView([sam, kim])).toEqual({
      projected: income(112_000, 83_000, 2_000),
      blended: income(152_000, 112_000, 2_000),
      ytd: income(123_000, 90_500),
    });
  });
});
