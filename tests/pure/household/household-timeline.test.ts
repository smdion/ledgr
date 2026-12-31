import { describe, expect, it } from "vitest";
import {
  householdTimeline,
  planAgeInYear,
  planEndAge,
  planWithdrawalsStartAge,
  planWithdrawalsStartYear,
  stopsWorkingYear,
  withLastDays,
} from "@/lib/pure/household/household-timeline";

/** Fictional households: the timeline must handle any of them. */
const person = (
  personId: number,
  birthYear: number,
  retirementAge = 65,
  endAge = 95,
) => ({ personId, birthYear, retirementAge, endAge });

/** A job: running on, or to its last day. */
const job = (personId: number, endDate: string | null = null) => ({
  personId,
  endDate,
});

const timeline = (
  people: ReturnType<typeof person>[],
  earnerIds: number[],
  primaryPersonId = 1,
) =>
  householdTimeline({
    people,
    primaryPersonId,
    jobs: earnerIds.map((id) => job(id)),
    baseYear: 2026,
  });

describe("householdTimeline", () => {
  it("one person: their own age and dates", () => {
    const t = timeline([person(1, 1980, 60, 90)], [1]);
    expect(t).toMatchObject({
      currentAge: 46,
      withdrawalsStartYear: 2040,
      projectionEndYear: 2070,
    });
  });

  it("two earners, same retirement age, four years apart: each keeps their own year", () => {
    const t = timeline([person(1, 1987, 55), person(2, 1991, 55)], [1, 2]);
    expect(t.currentAge).toBe(39);
    expect(t.withdrawalsStartYear).toBe(2046);
    expect(t.retirementYearByPerson).toEqual({ 1: 2042, 2: 2046 });
  });

  it("different retirement ages: the last earner's year, not the highest age", () => {
    const t = timeline([person(1, 1960, 70), person(2, 1990, 55)], [1, 2]);
    expect(t.withdrawalsStartYear).toBe(2045);
  });

  it("an earner isn't stopped early by a jobless spouse's younger retirement age", () => {
    const t = timeline([person(1, 1980, 65), person(2, 1980, 55)], [1]);
    expect(t.withdrawalsStartYear).toBe(2045);
  });

  it("a jobless spouse's later date doesn't hold the plan in accumulation", () => {
    const t = timeline([person(1, 1980, 60), person(2, 1990, 70)], [1]);
    expect(t.withdrawalsStartYear).toBe(2040);
    expect(t.retirementYearByPerson).toEqual({ 1: 2040 });
  });

  it("the earner needn't be the primary person", () => {
    const t = timeline([person(1, 1980, 60), person(2, 1985, 60)], [2], 1);
    expect(t.currentAge).toBe(46);
    expect(t.withdrawalsStartYear).toBe(2045);
  });

  it("a younger primary person anchors the ages", () => {
    const t = timeline([person(1, 1995), person(2, 1975)], [1, 2], 1);
    expect(t.currentAge).toBe(31);
  });

  it("no jobs: the last person's own retirement year", () => {
    const t = timeline([person(1, 1980, 60), person(2, 1985, 60)], []);
    expect(t.withdrawalsStartYear).toBe(2045);
    expect(t.retirementYearByPerson).toEqual({});
  });

  it("different end ages: the last person's end", () => {
    const t = timeline(
      [person(1, 1980, 65, 100), person(2, 1990, 65, 85)],
      [1],
    );
    expect(t.projectionEndYear).toBe(2080);
  });

  it("three people: one rule", () => {
    const t = timeline(
      [person(1, 1970, 60), person(2, 1972, 60), person(3, 2000, 40)],
      [1, 2, 3],
    );
    expect(t.withdrawalsStartYear).toBe(2040);
  });

  it("already retired: a year in the past", () => {
    const t = timeline([person(1, 1950, 65)], [1]);
    expect(t.withdrawalsStartYear).toBe(2015);
  });

  it("an unknown primary falls back to the first person", () => {
    const t = timeline([person(1, 1980), person(2, 1990)], [1, 2], 99);
    expect(t.currentAge).toBe(46);
  });
});

describe("planWithdrawalsStartYear", () => {
  it("matches the timeline", () => {
    const people = [person(1, 1987, 55), person(2, 1991, 55)];
    expect(planWithdrawalsStartYear(people, [job(1), job(2)])).toBe(
      timeline(people, [1, 2]).withdrawalsStartYear,
    );
  });

  it("someone retired who holds a job to a last day: withdrawals start when it is over", () => {
    // 70 in 2026, typed 65: the typed year is 2021. The job ends December 31, 2030.
    const people = [person(1, 1956, 65)];
    expect(planWithdrawalsStartYear(people, [job(1, "2030-12-31")])).toBe(2031);
  });
});

describe("stopsWorkingYear", () => {
  const ann = person(1, 1966, 62); // typed year 2028

  it.each([
    ["the typed year, with no last day", null, 2028],
    ["the typed year, when the job ends before it", "2026-06-30", 2028],
    ["the last day's year, when work ends inside it", "2031-06-30", 2031],
    ["the next year, when work fills the last one", "2031-12-31", 2032],
  ])("%s", (_, endDate, year) => {
    expect(stopsWorkingYear(ann, [job(1, endDate)])).toBe(year);
  });

  it("reads only the person's own jobs", () => {
    expect(stopsWorkingYear(ann, [job(2, "2035-12-31")])).toBe(2028);
  });
});

describe("withLastDays", () => {
  const ann = person(1, 1966, 62); // typed year 2028

  it("a job with no last day ends at the typed age when another runs past it", () => {
    const jobs = [job(1), job(1, "2031-12-31"), job(2)];
    expect(withLastDays(jobs, [ann, person(2, 1970)])).toEqual([
      job(1, "2027-12-31"),
      job(1, "2031-12-31"),
      job(2),
    ]);
  });

  it("leaves a lone job running on, and one beside a job that ends sooner", () => {
    expect(withLastDays([job(1)], [ann])).toEqual([job(1)]);
    const sooner = [job(1), job(1, "2027-03-31")];
    expect(withLastDays(sooner, [ann])).toEqual(sooner);
  });
});

describe("plan ages", () => {
  const plan = {
    asOfDate: new Date(2026, 5, 1),
    currentAge: 39,
    withdrawalsStartYear: 2046,
    projectionEndYear: 2086,
  };
  it("reads years on the primary person's scale", () => {
    expect(planAgeInYear(plan, 2030)).toBe(43);
    expect(planWithdrawalsStartAge(plan)).toBe(59);
    expect(planEndAge(plan)).toBe(99);
  });
});
