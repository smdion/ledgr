/** Each job's part of a year (capOnYearJobs) and the years that differ (yearSteps). Made-up jobs,
 *  worked by hand. */
import { describe, it, expect } from "vitest";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import type { CapPassRow } from "@/lib/pure/contributions/cap-pass";
import {
  capOnYearJobs,
  lastJobStepYear,
  yearSteps,
} from "@/lib/pure/contributions/year-job-shares";

const job = (
  id: number,
  startDate: string,
  endDate: string | null,
): CapJob => ({
  id,
  personId: 1,
  startDate,
  endDate,
  isSpeculative: false,
  firstCheckEarlyYear: null,
  payPeriod: "monthly",
  anchorPayDate: null,
  bonusMonth: null,
  bonusDayOfMonth: null,
});
const FOLLOWED = job(1, "2020-01-01", null);
const ENDS_IN_JUNE = job(2, "2021-01-01", "2032-06-30");
const pay = (j: CapJob) => ({
  job: j,
  salary: 60000,
  bonusGross: 0,
  totalComp: 60000,
});

const row = (
  id: number,
  jobId: number | null,
): CapPassRow & { retirementBehavior?: "stops_at_owner_retirement" } => ({
  id,
  personId: 1,
  jobId,
  performanceAccountId: null,
  accountType: "brokerage",
  contributionMethod: "fixed_annual",
  contributionValue: "1200",
  taxTreatment: "after_tax",
  employerMatchType: "fixed_annual",
  employerMatchValue: "600",
  employerMaxMatchPct: null,
  ownership: "individual",
});

const HOUSEHOLD = {
  people: [{ id: 1, birthYear: 1985 }],
  limits: {},
  filingStatus: "Single",
  asOf: new Date(2026, 7, 14),
  paidByHand: [],
};
const capIn = (
  taxYear: number,
  withdrawalsStartYear = 2050,
  second: CapJob = ENDS_IN_JUNE,
) => ({
  ...capOnYearJobs(
    [row(10, 1), row(20, 2), row(30, null)],
    { ...HOUSEHOLD, taxYear, withdrawalsStartYear },
    [FOLLOWED, second],
    [pay(FOLLOWED), pay(second)],
  ),
  pay: { total: 120000, held: 120000, byPerson: new Map([[1, 120000]]) },
});
const amounts = (year: Pick<ReturnType<typeof capIn>, "capped">) =>
  year.capped.map((c) => [
    c.id,
    Number(c.contributionValue),
    Number(c.employerMatchValue),
  ]);

describe("capOnYearJobs", () => {
  it("counts a whole year of each job held all year, and of a row with no job", () => {
    expect(amounts(capIn(2031))).toEqual([
      [10, 1200, 600],
      [20, 1200, 600],
      [30, 1200, 600],
    ]);
  });

  it("takes half the amount and half a set match of a job that ends June 30", () => {
    expect(amounts(capIn(2032))).toEqual([
      [10, 1200, 600],
      [20, 600, 300],
      [30, 1200, 600],
    ]);
  });

  it("leaves out an ended job's row and its pay", () => {
    const { capped, jobSalaries } = capIn(2033);
    expect(capped.map((c) => c.id)).toEqual([10, 30]);
    expect(jobSalaries.map((js) => js.job.id)).toEqual([1]);
  });

  it("takes the part of a job that ends in the retirement year, which stops there", () => {
    const [, ends, own] = capIn(2032, 2032).capped;
    expect(amounts({ capped: [ends!] })).toEqual([[20, 600, 300]]);
    expect(ends!.retirementBehavior).toBe("stops_at_owner_retirement");
    expect(own!.retirementBehavior).toBeUndefined();
  });

  it("keeps the split year's rows whole: their part-year entry takes the part", () => {
    const split = { year: 2032, leavers: [1], jobs: [] };
    const year = capOnYearJobs(
      [row(10, 1), row(20, 2)],
      { ...HOUSEHOLD, taxYear: 2032, withdrawalsStartYear: 2032, split },
      [FOLLOWED, ENDS_IN_JUNE],
      [pay(FOLLOWED), pay(ENDS_IN_JUNE)],
    );
    expect(amounts(year)[1]).toEqual([20, 1200, 600]);
  });

  it("after the retirement year, has no row of a job that ended in it", () => {
    expect(amounts(capIn(2034, 2032)).map(([id]) => id)).toEqual([10, 30]);
  });

  it("after the retirement year, counts a job that isn't followed by its own dates", () => {
    // Retired in 2030: the job is held all of 2031 and half of 2032, then not at all.
    expect(amounts(capIn(2031, 2030))[1]).toEqual([20, 1200, 600]);
    expect(amounts(capIn(2032, 2030))[1]).toEqual([20, 600, 300]);
    expect(amounts(capIn(2033, 2030)).map(([id]) => id)).toEqual([10, 30]);
  });

  it("has no row of a later job before its start, also after retirement", () => {
    const later = job(2, "2055-01-01", null);
    expect(amounts(capIn(2054, 2050, later)).map(([id]) => id)).toEqual([
      10, 30,
    ]);
    expect(amounts(capIn(2055, 2050, later))[1]).toEqual([20, 1200, 600]);
  });

  it("keeps the followed job's rows whole after retirement, past its last day too", () => {
    const followed = job(1, "2020-01-01", "2049-12-31");
    const year = (taxYear: number) =>
      capOnYearJobs(
        [row(10, 1)],
        { ...HOUSEHOLD, taxYear, withdrawalsStartYear: 2050 },
        [followed],
        [pay(followed)],
      );
    expect(amounts(year(2050))).toEqual([[10, 1200, 600]]);
    expect(amounts(year(2060))).toEqual([[10, 1200, 600]]);
  });
});

describe("capOnYearJobs, already past the retirement age (the plan's day is August 14, 2026)", () => {
  const ids = (year: ReturnType<typeof capIn>) => year.capped.map((c) => c.id);

  it("keeps a job that started after the retirement year and is held now", () => {
    expect(amounts(capIn(2028, 2020))[1]).toEqual([20, 1200, 600]);
    expect(ids(capIn(2026, 2020))).toEqual([10, 20, 30]);
  });

  it("has no row of a job that hasn't started in the plan's year, and a whole one after", () => {
    const next = job(2, "2027-01-01", null);
    expect(ids(capIn(2026, 2020, next))).toEqual([10, 30]);
    expect(amounts(capIn(2028, 2020, next))[1]).toEqual([20, 1200, 600]);
    // Retired in 2030, the job starts in 2031, the switch is in 2032.
    const late = job(2, "2031-01-01", null);
    expect(amounts(capIn(2032, 2030, late))[1]).toEqual([20, 1200, 600]);
  });

  it("doesn't stop a job ending in the plan's year at retirement, which is already past", () => {
    const october = job(2, "2021-01-01", "2026-10-31");
    const [, ends] = capIn(2026, 2020, october).capped;
    expect(ends!.id).toBe(20);
    expect(ends!.retirementBehavior).toBeUndefined();
    const [, stops] = capIn(2026, 2026, october).capped;
    expect(stops!.retirementBehavior).toBe("stops_at_owner_retirement");
  });
});

describe("capOnYearJobs, a job change on July 1, 2028", () => {
  const first = job(1, "2020-01-01", "2028-06-30");
  const next = job(2, "2028-07-01", null);
  const year = (taxYear: number, paidByHand: number[] = []) =>
    capOnYearJobs(
      [row(10, 1), row(20, 2), row(30, null)],
      { ...HOUSEHOLD, taxYear, withdrawalsStartYear: 2050, paidByHand },
      [first, next],
      [pay(first), pay(next)],
    );

  it("each job's row takes its own months, and a row with no job one job's pay", () => {
    expect(amounts(year(2027)).map(([id]) => id)).toEqual([10, 30]);
    const change = year(2028);
    expect(amounts(change)).toEqual([
      [10, 600, 300],
      [20, 600, 300],
      [30, 1200, 600],
    ]);
    expect(change.jobSalaries.map((js) => js.ownRowsOnly)).toEqual([
      undefined,
      true,
    ]);
    expect(amounts(year(2029)).map(([id]) => id)).toEqual([20, 30]);
  });

  it("a year a salary change alone pays keeps the last job's rows whole", () => {
    const only = (paidByHand: number[]) =>
      capOnYearJobs(
        [row(10, 1)],
        { ...HOUSEHOLD, taxYear: 2030, withdrawalsStartYear: 2050, paidByHand },
        [first],
        [pay(first)],
      );
    expect(amounts(only([]))).toEqual([]);
    expect(amounts(only([1]))).toEqual([[10, 1200, 600]]);
  });
});

describe("lastJobStepYear, retiring in 2050", () => {
  const cases: [string, CapJob, number][] = [
    ["a job with no end", job(2, "2021-01-01", null), 2051],
    ["one that ends the year before", job(2, "2021-01-01", "2049-06-30"), 2051],
    ["one that ends in it", job(2, "2021-01-01", "2050-03-31"), 2051],
    ["one that starts after it", job(2, "2055-01-01", null), 2056],
    ["one that ends after it", job(2, "2021-01-01", "2058-06-30"), 2059],
  ];
  it.each(cases)("%s", (_, second, expected) => {
    expect(lastJobStepYear([FOLLOWED, second], 2050, 2026)).toBe(expected);
  });
});

describe("yearSteps", () => {
  it("steps in the first year and in each year whose rows or money differ", () => {
    const steps = yearSteps((year) => capIn(year), 2030, 2040);
    expect(steps.map((s) => s.year)).toEqual([2030, 2032, 2033]);
  });

  it("always holds the first year, even past the last year", () => {
    const steps = yearSteps((year) => capIn(year), 2030, 2029);
    expect(steps.map((s) => s.year)).toEqual([2030]);
  });
});
