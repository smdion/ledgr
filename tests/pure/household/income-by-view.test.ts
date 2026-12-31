/** Which of a year's jobs each of the header's views counts. Worked by hand. */
import { describe, expect, it } from "vitest";
import {
  householdIncomeByView,
  incomeByView,
  type JobPayYear,
  type JobYear,
  paidByView,
  type PaidChecks,
  projectedEarnings,
} from "@/lib/pure/household/income-by-view";

type Pay = { gross: number; net: number; bonus?: number; count?: number };

/** A run of checks: pay and take-home, `bonus` of each in it, and how many checks. */
const checks = ({ gross, net, bonus = 0, count = 12 }: Pay): PaidChecks => ({
  gross: gross - bonus,
  net: net - bonus,
  bonusGross: bonus,
  bonusNet: bonus,
  preTax: 0,
  federal: 0,
  ficaSS: 0,
  ficaMedicare: 0,
  fica: 0,
  postTax: 0,
  bonusFederal: 0,
  bonusFica: 0,
  checks: [{ salary: 100_000, count }],
});
const year = (pay: Pay): JobYear => {
  const bonus = pay.bonus ?? 0;
  return {
    earnings: {
      gross: pay.gross,
      netRegular: pay.net - bonus,
      bonus,
      netBonus: bonus,
      salary: pay.gross - bonus,
      otherCashPay: 0,
      imputedIncome: 0,
      federalWages: 0,
      preTaxFederal: 0,
      ficaWages: 0,
      federalWithheld: 0,
      hsaOutsidePayroll: 0,
    },
    paid: checks(pay),
  };
};
const income = (gross: number, net: number, bonus = 0) => ({
  gross,
  net,
  bonusGross: bonus,
  bonusNet: bonus,
});

// $80,000 a year to June 30, then $100,000 from July 1; four months of the second paid. Its saving
// rate rose late in the year, so a year at today's rate takes home less than the real one.
const left: JobPayYear = {
  projected: null,
  yearEnd: year({ gross: 40_000, net: 29_000 }),
  soFar: checks({ gross: 40_000, net: 29_000 }),
};
const held: JobPayYear = {
  projected: year({ gross: 52_000, net: 35_000, bonus: 2_000 }),
  yearEnd: year({ gross: 52_000, net: 38_000, bonus: 2_000 }),
  soFar: checks({ gross: 33_000, net: 24_000, count: 8 }),
};

describe("a person's jobs by view", () => {
  it("Projected: the job held today; Year-end: both; Year to date: what both have paid", () => {
    expect(incomeByView([held, left])).toEqual({
      projected: income(52_000, 35_000, 2_000),
      blended: income(92_000, 67_000, 2_000),
      ytd: income(73_000, 53_000),
    });
  });

  it("the checks count the same jobs, a bonus on its own line", () => {
    const paid = paidByView([held, left]);
    expect(paid.projected).toMatchObject({
      gross: 50_000,
      net: 33_000,
      bonusGross: 2_000,
      checks: [{ count: 12 }],
    });
    expect(paid.blended).toMatchObject({
      gross: 90_000,
      net: 65_000,
      checks: [{ count: 12 }, { count: 12 }],
    });
    expect(paid.ytd).toMatchObject({
      gross: 73_000,
      net: 53_000,
      checks: [{ count: 8 }, { count: 12 }],
    });
  });

  it("with no job held today, Projected is $0, and has no earnings to tax", () => {
    expect(incomeByView([left]).projected).toEqual(income(0, 0));
    expect(projectedEarnings([left])).toBeNull();
    expect(projectedEarnings([held, left])).toMatchObject({ gross: 52_000 });
  });

  it("the household's is its people's added up, view by view", () => {
    const sam = incomeByView([held, left]);
    const kim = incomeByView([
      {
        projected: year({ gross: 60_000, net: 45_000 }),
        yearEnd: year({ gross: 60_000, net: 45_000 }),
        soFar: checks({ gross: 50_000, net: 37_500 }),
      },
    ]);
    expect(householdIncomeByView([sam, kim])).toEqual({
      projected: income(112_000, 80_000, 2_000),
      blended: income(152_000, 112_000, 2_000),
      ytd: income(123_000, 90_500),
    });
  });
});
