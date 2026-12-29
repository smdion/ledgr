/** A year's pay from the jobs' dates: each job pays in the months it is held, worked by hand from
 *  its yearly pay. One household salary with no job listed is a job held throughout. */
import { describe, expect, it } from "vitest";
import {
  type PayInput,
  todaysPayByYear,
  yearZeroPayShare,
} from "@/lib/pure/engine/projection-year-handlers/at-work";
import { planJobs } from "../../fixtures/plan-jobs";
import { household } from "../../fixtures/two-person-household";

/** Ann at 120,000 and Bo at 60,000 from January 1, 2026; the plan retires in 2040. */
const input = (changes: Partial<PayInput> = {}): PayInput => ({
  asOfDate: new Date(2026, 0, 1),
  retirementYear: 2040,
  currentSalary: 180_000,
  salaryByPerson: { 1: 120_000, 2: 60_000 },
  salaryOverrides: [],
  ...changes,
});
const payIn = (year: number, changes: Partial<PayInput>) => {
  const { byPerson, ...pay } = todaysPayByYear(input(changes))(year);
  return { ...pay, ann: byPerson.get(1), bo: byPerson.get(2) };
};

describe("todaysPayByYear", () => {
  it("with no dates, everyone works every year", () => {
    expect(payIn(2030, {})).toMatchObject({
      salary: 180_000,
      ann: 120_000,
      bo: 60_000,
      away: [],
      nobodyAtWork: false,
    });
  });

  // July to December: 6 × 5,000.
  it("a job that starts July 1 pays 30,000 in its first year, 60,000 in the next", () => {
    const jobs = planJobs({ 2: { pay: 60_000, start: "2026-07-01" } });
    expect(payIn(2026, { jobs }).bo).toBe(30_000);
    expect(payIn(2027, { jobs }).bo).toBe(60_000);
  });

  // 6 × 10,000 + 6 × 11,666.67 = 130,000.
  it("a job change on July 1 pays each job its own months: 130,000, then 140,000", () => {
    const jobs = planJobs({
      1: [
        { pay: 120_000, end: "2026-06-30" },
        { pay: 140_000, start: "2026-07-01" },
      ],
    });
    expect(payIn(2026, { jobs }).ann).toBeCloseTo(130_000, 6);
    expect(payIn(2027, { jobs }).ann).toBe(140_000);
  });

  // 90,000 + 30,000; in 2027 the second one's January to March: 90,000 + 7,500.
  it("two jobs at once both pay, each to its own end", () => {
    const jobs = planJobs({
      1: [{ pay: 90_000 }, { pay: 30_000, end: "2027-03-31" }],
    });
    expect(payIn(2026, { jobs }).ann).toBe(120_000);
    expect(payIn(2027, { jobs }).ann).toBe(97_500);
    expect(payIn(2028, { jobs }).ann).toBe(90_000);
  });

  // Bo's typed year is 2030 and the job has no last day: no pay from 2030, while Bo's contribution
  // rows run on, so the pay they are a share of keeps Bo's 60,000. With a last day, neither.
  it("someone retired by their typed age isn't paid, but still counts in the pay rows are read on", () => {
    const retirementYearByPerson = { 1: 2040, 2: 2030 };
    expect(payIn(2030, { retirementYearByPerson })).toMatchObject({
      salary: 120_000,
      away: [2],
      jobsPayHeld: 180_000,
    });
    const jobs = planJobs({ 2: { pay: 60_000, end: "2029-12-31" } });
    expect(payIn(2030, { retirementYearByPerson, jobs })).toMatchObject({
      salary: 120_000,
      away: [2],
      jobsPayHeld: 120_000,
    });
  });

  // October 1 leaves 3 months: November and December are 2 of them. 60,000 × 2/3 a year, of which
  // the engine takes 3/12: 10,000, two months at 5,000.
  it("the plan's first year is a yearly rate over the months left in it", () => {
    const jobs = planJobs({ 2: { pay: 60_000, start: "2026-11-01" } });
    const asOfDate = new Date(2026, 9, 1);
    expect(payIn(2026, { jobs, asOfDate }).bo).toBeCloseTo(40_000, 6);
  });

  it("someone between jobs is away, and has stopped only once a job has started", () => {
    const ended = planJobs({ 2: { pay: 60_000, end: 2026 } });
    expect(payIn(2027, { jobs: ended })).toMatchObject({
      salary: 120_000,
      bo: 0,
      away: [2],
      someoneStopped: true,
      jobsPayHeld: 120_000,
    });
    const later = planJobs({ 2: { pay: 60_000, start: 2028 } });
    expect(payIn(2027, { jobs: later })).toMatchObject({
      away: [2],
      someoneStopped: false,
    });
  });

  it("someone retired before the plan is away, job or not", () => {
    const retired = { retirementYearByPerson: { 1: 2040, 2: 2030 } };
    expect(payIn(2029, retired).away).toEqual([]);
    expect(payIn(2030, retired).away).toEqual([2]);
  });

  // Bo's typed year is 2030. The full-time job has no last day, so it stops there; the part-time
  // one runs to its own last day, June 30, 2032: 6 × 2,000 in that year.
  it("a job with a last day pays until it, past the typed retirement year", () => {
    const jobs = planJobs({
      2: [{ pay: 60_000 }, { pay: 24_000, end: "2032-06-30" }],
    });
    const retired = { jobs, retirementYearByPerson: { 1: 2040, 2: 2030 } };
    expect(payIn(2029, retired).bo).toBe(84_000);
    expect(payIn(2030, retired).bo).toBe(24_000);
    expect(payIn(2032, retired).bo).toBe(12_000);
    expect(payIn(2033, retired).away).toEqual([2]);
  });

  it("one household salary stops with its earner's job", () => {
    const pay = payIn(2027, {
      salaryByPerson: undefined,
      salaryPersonId: 1,
      jobs: planJobs({ 1: { pay: 180_000, end: 2026 } }),
    });
    expect(pay).toMatchObject({ salary: 0, nobodyAtWork: true });
  });

  it("a salary set by year after someone's last job means they are paid", () => {
    const jobs = planJobs({ 2: { pay: 60_000, end: 2026 } });
    const change = (value: number) => ({
      jobs,
      perPersonSalaryOverrides: [{ personId: 2, year: 2027, value }],
    });
    expect(payIn(2027, change(30_000))).toMatchObject({
      away: [],
      paidByHand: [2],
    });
    expect(payIn(2027, change(0)).away).toEqual([2]);
  });
});

// As of April 1, 9 months are left. Year 0's pay is a rate over them; the tax year is the whole
// calendar year, at the months each job is held in it.
describe("yearZeroPayShare", () => {
  const asOfDate = new Date(2026, 3, 1);
  const inYear = (start: string | undefined) => {
    const jobs = planJobs({ 2: { pay: 60_000, start } });
    const { jobsPay } = todaysPayByYear(input({ asOfDate, jobs }))(2026);
    const context = { input: household([], { asOfDate }), jobs };
    return yearZeroPayShare(context, 2, jobsPay) * jobsPay.byPerson.get(2)!;
  };

  it("a job held all year is its whole pay", () => {
    expect(inYear(undefined)).toBe(60_000);
  });

  // March to December, 10 × 5,000; June to December, 7 × 5,000.
  it("a job started in the year is its own months, before the plan or after", () => {
    expect(inYear("2026-03-01")).toBeCloseTo(50_000, 6);
    expect(inYear("2026-06-01")).toBeCloseTo(35_000, 6);
  });
});
