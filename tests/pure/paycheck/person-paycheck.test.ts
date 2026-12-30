/** A person's year over their jobs: what each view adds up, and what the year leaves out. Invented
 *  jobs only. */
import { describe, expect, it } from "vitest";
import {
  type JobPayYear,
  paidThrough,
} from "@/lib/pure/household/income-by-view";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { jobYearEarnings } from "@/lib/pure/paycheck/job-year-earnings";
import { personYear, yearEarnings } from "@/lib/pure/paycheck/person-paycheck";
import { cents } from "../../fixtures/answer-key";
import { job } from "../fixtures/paycheck-answer-key";

/** A biweekly job held all year, `paid` of its 26 checks in. */
function payYear(salary: number, paid: number, held = true): JobPayYear {
  const paycheck = calculatePaycheck(job({ salary, period: "biweekly" }));
  const year = jobYearEarnings({
    salary,
    divisor: 26,
    paycheck,
    contributionAccounts: [],
    deductions: [],
  });
  return {
    projected: held ? year : null,
    yearEnd: year,
    soFar: paidThrough(paycheck, salary, paid),
  };
}

describe("personYear", () => {
  it("adds every job at year-end and only the jobs held today in Projected", () => {
    const year = personYear([payYear(104_000, 10), payYear(52_000, 26, false)]);
    cents(year.years!.projected.gross, 104_000);
    cents(year.years!.blended.gross, 156_000);
    // 10 × $4,000 + 26 × $2,000
    cents(year.years!.ytd.gross, 92_000);
    cents(year.projectedEarnings!.gross, 104_000);
    cents(year.earnings!.gross, 156_000);
  });

  it("has no figures for a person with no job in the year", () => {
    expect(personYear([])).toEqual({
      earnings: null,
      projectedEarnings: null,
      income: null,
      years: null,
    });
  });
});

describe("yearEarnings", () => {
  const acme = { id: 1, employerName: "Acme", startDate: "2026-07-01" };
  const shown = {
    pay: payYear(104_000, 10),
    bonusUndated: false,
    periodsBeforeStart: 0,
  };
  const others = { endedJobs: [], jobs: [], undatedBonusEmployers: [] };

  it("names each employer whose bonus has no date, and none when every bonus has one", () => {
    expect(yearEarnings(acme, shown, others).bonusNotCounted).toEqual([]);
    expect(
      yearEarnings(
        acme,
        { ...shown, bonusUndated: true },
        { ...others, undatedBonusEmployers: ["Birch"] },
      ).bonusNotCounted,
    ).toEqual(["Acme", "Birch"]);
  });

  it("says pay before the start isn't counted, unless a job ended this year", () => {
    const started = { ...shown, periodsBeforeStart: 13 };
    expect(yearEarnings(acme, started, others).yearPayNote).toEqual({
      startDate: "2026-07-01",
    });
    expect(
      yearEarnings(acme, started, { ...others, endedJobs: [{}] }).yearPayNote,
    ).toBeNull();
    expect(yearEarnings(acme, shown, others).yearPayNote).toBeNull();
  });
});
