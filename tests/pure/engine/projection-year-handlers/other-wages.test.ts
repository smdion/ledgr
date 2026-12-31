/**
 * The jobs' other pay in a year's wages (`otherWagesOn`): its amount today
 * as a share of the same jobs' pay. Self-derived.
 */
import { describe, expect, it } from "vitest";
import { otherWagesOn } from "@/lib/pure/engine/projection-year-handlers/other-wages";
import { calculateProjection } from "@/lib/pure/engine";
import { acct, household } from "../../fixtures/two-person-household";
import { planJobs } from "../../fixtures/plan-jobs";

/** Ann's job pays 100,000 and 5,200 of other pay, Bo's 50,000. */
const jobsPay = {
  total: 150_000,
  byPerson: new Map([
    [1, 100_000],
    [2, 50_000],
  ]),
  otherByPerson: new Map([[1, 5_200]]),
};

describe("otherWagesOn", () => {
  it("grows with the salary: 5,200 on 100,000 is 5,356 on 103,000", () => {
    const { total, withOther } = otherWagesOn(jobsPay, {
      1: 103_000,
      2: 51_500,
    });
    expect(total).toBe(5_356);
    expect(withOther).toEqual({ 1: 108_356, 2: 51_500 });
  });

  it("stops with the pay: none on a salary of 0", () => {
    expect(otherWagesOn(jobsPay, { 1: 0, 2: 50_000 }).total).toBe(0);
  });
});

describe("the input's jobs", () => {
  const run = (overrides: Parameters<typeof household>[1]) => () =>
    calculateProjection(
      household([acct("Traditional IRA", "ira", 100_000, 1)], {
        withdrawalsStartYear: 2035,
        ...overrides,
      }),
    );

  it("name an earner: a person with no salary is refused", () => {
    expect(
      run({
        salaryByPerson: { 1: 100_000 },
        jobs: planJobs({ 2: { pay: 50_000, otherWages: 5_200 } }),
      }),
    ).toThrow(/A job names person 2, who has no salary/);
  });

  it("pay 0 or more, other pay too", () => {
    expect(
      run({
        salaryByPerson: { 1: 100_000 },
        jobs: planJobs({ 1: { pay: 100_000, otherWages: -1 } }),
      }),
    ).toThrow(/other wages must each be 0 or more/);
  });
});
