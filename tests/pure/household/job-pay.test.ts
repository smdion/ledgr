/** The months a job is held for, part months by their days, and a year's shares of its pay. */
import { describe, expect, it } from "vitest";
import {
  jobShares,
  lastJob,
  lastJobBefore,
  monthsAtWork,
  monthsHeld,
  payRateSteps,
  planMonths,
  salaryOfAllJobs,
  wholeYear,
  workEnds,
} from "@/lib/pure/household/job-pay";

const job = (startDate: string, endDate: string | null = null) => ({
  startDate,
  endDate,
});
const in2026 = wholeYear(2026);

describe("monthsHeld", () => {
  it.each([
    ["2020-01-01", null, 12],
    ["2026-07-01", null, 6],
    ["2026-06-16", null, 6.5],
    ["2020-01-01", "2026-06-30", 6],
    ["2020-01-01", "2026-06-15", 5.5],
    ["2020-01-01", "2026-02-14", 1.5],
    ["2027-01-01", null, 0],
    ["2020-01-01", "2025-12-31", 0],
    ["2026-04-16", "2026-06-15", 2],
  ])("%s to %s: %d months of 2026", (start, end, months) => {
    expect(monthsHeld(job(start, end), in2026)).toBe(months);
  });

  it("a job change counts every day once", () => {
    for (const day of ["02", "14", "15", "16", "30"]) {
      const before = String(Number(day) - 1).padStart(2, "0");
      const old = job("2020-01-01", `2026-06-${before}`);
      const next = job(`2026-06-${day}`);
      const both = monthsHeld(old, in2026) + monthsHeld(next, in2026);
      expect(both).toBeCloseTo(12, 10);
      expect(monthsAtWork([old, next], in2026)).toBe(12);
    }
  });

  // Leaving on June 10 and starting on June 20 is 9 days without pay, of June's 30: at $130,000
  // a year, $3,250.
  it("a gap between jobs loses its own days, not a month", () => {
    const jobs = [job("2020-01-01", "2026-06-10"), job("2026-06-20")];
    expect(12 - monthsAtWork(jobs, in2026)).toBeCloseTo(9 / 30, 10);
  });
});

describe("a person's months at work", () => {
  const jobs = [
    job("2020-01-01", "2026-04-30"),
    job("2026-03-01", "2026-09-30"),
  ];

  it("count once a month two jobs share, and end with the later one", () => {
    expect(monthsAtWork(jobs, in2026)).toBe(9);
    expect(workEnds(jobs, in2026)).toBe(9);
    expect(lastJob(jobs)).toBe(jobs[1]);
    expect(lastJob([jobs[1]!, job("2019-01-01")])).toEqual(job("2019-01-01"));
  });

  it("retires from the last one that starts by the retirement year", () => {
    const later = job("2027-01-01");
    expect(lastJobBefore([...jobs, later], 2026)).toBe(jobs[1]);
    expect(lastJobBefore([...jobs, later], 2027)).toBe(later);
    expect(lastJobBefore([later], 2026)).toBeUndefined();
  });
});

describe("jobShares", () => {
  const year = {
    year: 2026,
    asOf: new Date(2026, 8, 30),
    withdrawalsStartYear: 2040,
    workMonths: undefined,
  };

  it("are shares of the months left in the plan's first year: October to December", () => {
    expect(planMonths(2026, year.asOf)).toEqual({
      year: 2026,
      start: 9,
      end: 12,
    });
    expect(jobShares([job("2026-11-01")], year)).toEqual({
      shares: [2 / 3],
      worked: 2 / 3,
    });
  });

  // 6 months worked in the retirement year: a job held in all of them is whole, not 12/6.
  it("are shares of the months worked in the retirement year", () => {
    const retiring = {
      ...year,
      year: 2030,
      withdrawalsStartYear: 2030,
      workMonths: 6,
    };
    const jobs = [job("2020-01-01"), job("2030-04-01", "2030-06-30")];
    expect(jobShares(jobs, retiring).shares).toEqual([1, 0.5]);
  });

  it("with no month left, are the jobs held at that point", () => {
    const december = { ...year, asOf: new Date(2026, 11, 20) };
    const jobs = [job("2020-01-01"), job("2027-01-01")];
    expect(jobShares(jobs, december)).toEqual({ shares: [1, 0], worked: 1 });
    // A last day on December 24 is still a whole yearly rate.
    const ending = [job("2020-01-01", "2026-12-24")];
    expect(jobShares(ending, december)).toEqual({ shares: [1], worked: 1 });
  });
});

describe("payRateSteps", () => {
  const plan = {
    asOf: new Date(2026, 0, 1),
    withdrawalsStartYear: 2040,
    workMonths: undefined,
  };
  const paid = (pay: number, start: string, end: string | null = null) => ({
    ...job(start, end),
    personId: 1,
    pay,
    otherWages: 0,
  });

  it("starts when a changed job is held, and steps when the jobs' yearly rate does", () => {
    // $100,000 to June 30, 2028, then $140,000: 2028 pays 50,000 + 70,000.
    const jobs = [
      paid(100_000, "2020-01-01", "2028-06-30"),
      paid(140_000, "2028-07-01"),
    ];
    const years = { from: 2026, through: 2031 };
    const next = [
      { year: 2028, pay: 120_000 },
      { year: 2029, pay: 140_000 },
    ];
    expect(payRateSteps(jobs, [false, true], plan, years)).toEqual(next);
    expect(payRateSteps(jobs, [true, false], plan, years)).toEqual([
      { year: 2026, pay: 100_000 },
      ...next,
    ]);
    expect(payRateSteps(jobs, [false, false], plan, years)).toEqual([]);
  });

  it("is a yearly rate over the months worked, with none in a year with no job", () => {
    const jobs = [paid(100_000, "2028-07-01", "2028-12-31")];
    expect(
      payRateSteps(jobs, [true], plan, { from: 2027, through: 2030 }),
    ).toEqual([{ year: 2028, pay: 100_000 }]);
  });
});

describe("salaryOfAllJobs", () => {
  it("scales the first job's salary by every job's pay", () => {
    // 80,000 of salary in 100,000 of pay, with a second job's 50,000.
    const first = 100_000;
    expect(salaryOfAllJobs(80_000, { first, all: 150_000 })).toBe(120_000);
    expect(salaryOfAllJobs(80_000, { first, all: first })).toBe(80_000);
    expect(salaryOfAllJobs(0, { first: 0, all: 0 })).toBe(0);
  });
});
