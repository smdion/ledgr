/** A year's pay by job before the months each is held are counted: the year's salary change, else a
 *  raise after year 0 (capped). */
import { describe, expect, it } from "vitest";
import {
  projectPay,
  startingPay,
} from "@/lib/pure/engine/projection-year-handlers/year-salary";
import { buildInflationPath } from "@/lib/pure/engine/inflation-path";
import { household } from "../../fixtures/two-person-household";
import { planJobs } from "../../fixtures/plan-jobs";

const ctx = (
  twoEarners: boolean,
  more: {
    perPersonSalaryOverrides?: Map<number, Map<number, number>>;
    salaryCap?: number | null;
    rate?: number | null;
    rateByPerson?: Record<number, number | null>;
    /** The plan's inflation is 3%; each year's shock moves it. */
    shocks?: number[];
  } = {},
) => ({
  input: household([], {
    salaryCap: more.salaryCap ?? null,
    salaryByPerson: twoEarners ? { 1: 60_000, 2: 40_000 } : { 1: 100_000 },
    // Everyone's raise, but for those with their own.
    salaryGrowthRate: more.rate === undefined ? 0.1 : more.rate,
    salaryGrowthRateByPerson: more.rateByPerson,
  }),
  jobs: twoEarners
    ? planJobs({ 1: { pay: 60_000 }, 2: { pay: 40_000 } })
    : planJobs({ 1: { pay: 100_000 } }),
  inflation: buildInflationPath({
    inflationRate: 0.03,
    postRetirementRaise: undefined,
    baseYear: 2026,
    shocks: more.shocks,
  }),
  perPersonSalaryOverrides:
    more.perPersonSalaryOverrides ?? new Map<number, Map<number, number>>(),
});

describe("projectPay", () => {
  it("year 0 keeps the starting pay; a later year takes its raise, capped in today's dollars", () => {
    const c = ctx(false, { salaryCap: 105_000 });
    const start = startingPay(c);
    expect(projectPay(c, start, 2026, 0).byJob).toEqual([100_000]);
    // The raise's 110,000 is held to 105,000 × 1.03.
    expect(projectPay(c, start, 2027, 1).byJob[0]).toBeCloseTo(108_150, 6);
  });

  it("in a trial, the cap rises with that trial's own inflation", () => {
    // 3% shocked by 5 points: 101,000 × 1.08, below the raise's 110,000.
    const c = ctx(false, { salaryCap: 101_000, shocks: [0, 0.05] });
    expect(projectPay(c, startingPay(c), 2027, 1).byJob[0]).toBeCloseTo(
      109_080,
      6,
    );
  });

  it("a year's change is kept beside the job's own pay, floored at $0", () => {
    const c = ctx(false, {
      perPersonSalaryOverrides: new Map([[2026, new Map([[1, -5]])]]),
    });
    const pay = projectPay(c, startingPay(c), 2026, 0);
    expect(pay.typed.get(1)).toBe(0);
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

  it("no raise typed follows inflation: 100,000, then 103,000, then 106,090", () => {
    const c = ctx(false, { rate: null });
    const y0 = projectPay(c, startingPay(c), 2026, 0);
    expect(y0.byJob).toEqual([100_000]);
    const y1 = projectPay(c, y0, 2027, 1);
    expect(y1.byJob[0]).toBeCloseTo(103_000, 6);
    expect(projectPay(c, y1, 2028, 2).byJob[0]).toBeCloseTo(106_090, 6);
  });

  it("a typed 0% is no raise, whatever inflation does", () => {
    const c = ctx(false, { rate: 0, shocks: [0, 0.05] });
    expect(projectPay(c, startingPay(c), 2027, 1).byJob).toEqual([100_000]);
  });

  it("in a trial, no raise typed follows that year's own inflation; a typed raise doesn't move", () => {
    // 3% shocked by 5 points: 8%.
    const shocks = [0, 0.05];
    const blank = ctx(false, { rate: null, shocks });
    const typed = ctx(false, { rate: 0.03, shocks });
    const next = (c: typeof blank) =>
      projectPay(c, startingPay(c), 2027, 1).byJob[0];
    expect(next(blank)).toBeCloseTo(108_000, 6);
    expect(next(typed)).toBeCloseTo(103_000, 6);
  });

  it("per person, one with no raise typed follows inflation, not the household's raise", () => {
    const c = ctx(true, { rate: 0.1, rateByPerson: { 1: 0, 2: null } });
    const next = projectPay(c, startingPay(c), 2027, 1);
    expect(next.byJob[0]).toBe(60_000);
    expect(next.byJob[1]).toBeCloseTo(41_200, 6);
  });

  it("with no raise typed, a year's change holds its year, then follows inflation, as the cap does", () => {
    const c = ctx(false, {
      rate: null,
      salaryCap: 82_000,
      perPersonSalaryOverrides: new Map([[2027, new Map([[1, 80_000]])]]),
    });
    const y1 = projectPay(c, startingPay(c), 2027, 1);
    expect(y1.typed.get(1)).toBe(80_000);
    // 80,000 × 1.03; the cap is 82,000 × 1.03² by then.
    expect(projectPay(c, y1, 2028, 2).typed.get(1)).toBeCloseTo(82_400, 6);
  });
});
