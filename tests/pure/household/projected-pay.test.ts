/** A job's pay as a projection grows it: the formula bonus, and $0 for a job with no pay recorded. */
import { describe, expect, it } from "vitest";
import { projectedJobPay } from "@/lib/pure/household/projected-pay";
import { salaryEntry } from "../../helpers/salary-entry";

describe("projectedJobPay", () => {
  const salaries = new Map([
    [
      1,
      salaryEntry({
        salary: 100_000,
        bonusPercent: 0.1,
        bonusOverride: { amount: 4_000, year: 2026 },
      }),
    ],
  ]);

  it("grows the formula's 10,000 bonus, never this year's set 4,000", () => {
    expect(projectedJobPay(salaries, 1, 2026)).toEqual({
      salary: 100_000,
      bonusGross: 10_000,
      baseSalary: 100_000,
      totalComp: 110_000,
    });
  });

  it("counts a job with no pay recorded as $0", () => {
    expect(projectedJobPay(salaries, 2, 2026)).toEqual({
      salary: 0,
      bonusGross: 0,
      baseSalary: 0,
      totalComp: 0,
    });
  });
});
