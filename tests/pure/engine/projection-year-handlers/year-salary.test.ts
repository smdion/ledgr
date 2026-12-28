/** A year's pay by job before the months each is held are counted: the year's salary change, else a
 *  raise after year 0 (capped). */
import { describe, expect, it } from "vitest";
import {
  projectPay,
  startingPay,
} from "@/lib/pure/engine/projection-year-handlers/year-salary";
import { household } from "../../fixtures/two-person-household";
import { planJobs } from "../../fixtures/plan-jobs";

const ctx = (
  perPerson: boolean,
  more: {
    salaryOverrideMap?: Map<number, number>;
    perPersonSalaryOverrides?: Map<number, Map<number, number>>;
    salaryCap?: number | null;
    rate?: number;
    rateByPerson?: Record<number, number>;
  } = {},
) => ({
  input: household([], {
    salaryCap: more.salaryCap ?? null,
    salaryGrowthRateByPerson: more.rateByPerson,
  }),
  jobs: perPerson
    ? planJobs({ 1: { pay: 60_000 }, 2: { pay: 40_000 } })
    : planJobs({ 1: { pay: 100_000 } }),
  salaryGrowthRate: more.rate ?? 0.1,
  salaryOverrideMap: more.salaryOverrideMap ?? new Map<number, number>(),
  perPersonSalaryOverrides:
    more.perPersonSalaryOverrides ?? new Map<number, Map<number, number>>(),
  hasPerPersonSalary: perPerson,
});

describe("projectPay", () => {
  it("year 0 keeps the starting pay; a later year takes its raise, capped", () => {
    const c = ctx(false, { salaryCap: 105_000 });
    const start = startingPay(c);
    expect(projectPay(c, start, 2026, 0).byJob).toEqual([100_000]);
    expect(projectPay(c, start, 2027, 1).byJob).toEqual([105_000]);
  });

  it("a year's change is kept beside the job's own pay, floored at $0", () => {
    const c = ctx(false, { salaryOverrideMap: new Map([[2026, -5]]) });
    const pay = projectPay(c, startingPay(c), 2026, 0);
    expect(pay.typed.get(null)).toBe(0);
    expect(pay.byJob).toEqual([100_000]);
  });

  it("per person, each one's own change or raise, and the change grows after its year", () => {
    const c = ctx(true, {
      perPersonSalaryOverrides: new Map([[2027, new Map([[2, 50_000]])]]),
    });
    const y1 = projectPay(c, startingPay(c), 2027, 1);
    expect(y1.byJob[0]).toBeCloseTo(66_000, 6);
    expect([...y1.typed]).toEqual([[2, 50_000]]);
    expect(projectPay(c, y1, 2028, 2).typed.get(2)).toBeCloseTo(55_000, 6);
  });

  it("a negative raise lowers pay each year after year 0: 95,000, then 90,250", () => {
    const c = ctx(false, { rate: -0.05 });
    const y1 = projectPay(c, startingPay(c), 2027, 1);
    expect(y1.byJob[0]).toBeCloseTo(95_000, 6);
    expect(projectPay(c, y1, 2028, 2).byJob[0]).toBeCloseTo(90_250, 6);
  });

  it("per person, a negative raise lowers each one's pay, floored at $0", () => {
    // Person 2's own rate, -150%, isn't clamped at -100%: their pay floors at $0.
    const c = ctx(true, { rate: -0.05, rateByPerson: { 2: -1.5 } });
    const next = projectPay(c, startingPay(c), 2027, 1);
    expect(next.byJob[0]).toBeCloseTo(57_000, 6);
    expect(next.byJob[1]).toBe(0);
  });
});
