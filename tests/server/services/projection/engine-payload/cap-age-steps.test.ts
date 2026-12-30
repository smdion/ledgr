/**
 * A profile's rows on each year's jobs, capped at its ages, as the engine's
 * switches (profileYearSteps). Invented figures, worked by hand.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { profileYearSteps } from "@/server/services/projection/engine-payload/age-steps";
import { FALLBACK_CONTRIBUTION_RATE } from "@/lib/constants";
import { planJobs } from "../../../../pure/fixtures/plan-jobs";

const limits = {
  "401k_employee_limit": 20000,
  "401k_catchup_limit": 7000,
  "401k_super_catchup_limit": 10000,
  "401k_total_additions_limit": 72_000,
  "401k_compensation_limit": 360_000,
};
const job = (id: number, startDate: string, endDate: string | null) => ({
  id,
  personId: 1,
  startDate,
  endDate,
  isSpeculative: false,
  firstCheckEarlyYear: null,
  payPeriod: "monthly" as const,
  anchorPayDate: null,
  bonusMonth: null,
  bonusDayOfMonth: null,
});
const row = (id: number, jobId: number, percent: string) => ({
  id,
  personId: 1,
  jobId,
  performanceAccountId: null,
  accountType: "401k" as const,
  subType: null,
  label: null,
  parentCategory: "Retirement",
  contributionMethod: "percent_of_salary" as const,
  contributionValue: percent,
  taxTreatment: "pre_tax",
  employerMatchType: null,
  employerMatchValue: null,
  employerMaxMatchPct: null,
  isPayrollDeducted: true,
  fromBonus: false,
  allocationPriority: 0,
  ownership: "individual" as const,
});
type Held = { job: ReturnType<typeof job>; salary: number };

/** Alex's rows from 2030; Alex turns 50 in 2035, when the catch-up starts. */
function steps(rows: ReturnType<typeof row>[], held: Held[], through: number) {
  return profileYearSteps(
    rows,
    {
      jobs: held.map((h) => h.job),
      pays: held.map((h) => ({ ...h, bonusGross: 0, totalComp: h.salary })),
    },
    {
      people: [{ id: 1, birthYear: 1985 }],
      limits,
      filingStatus: "MFJ",
      asOf: new Date(2030, 0, 1),
    },
    {
      asOfDate: new Date(2030, 0, 1),
      retirementYear: 2060,
      currentSalary: held[0]!.salary,
      salaryPersonId: 1,
      salaryOverrides: [],
      jobs: planJobs({
        1: held.map((h) => ({
          pay: h.salary,
          start: h.job.startDate,
          end: h.job.endDate ?? undefined,
        })),
      }),
    },
    { from: 2030, through },
    {
      perfCategoryMap: new Map<number, string>(),
      perfRetirementBehaviorMap: new Map<number, string>(),
      perfContributionScalingMap: new Map<number, string>(),
      personNameById: new Map([[1, "Alex"]]),
      limits,
    },
  ).map((s) => [s.year, s.contributionRate, s.contributionSpecs.length]);
}
const ALWAYS = { job: job(10, "2015-01-01", null), salary: 200_000 };

describe("profileYearSteps", () => {
  // 15% of 200,000, 30,000, stops at the 20,000 limit (10% of pay), then at the 27,000 at 50
  // (13.5%). What is over is pay, not saving.
  it("steps at the first year, then at each year the ages cap differently", () => {
    expect(steps([row(1, 10, "15")], [ALWAYS], 2036)).toEqual([
      [2030, 0.1, 1],
      [2035, 0.135, 1],
    ]);
  });

  it("always holds the first year, even past the last year", () => {
    expect(steps([row(1, 10, "15")], [ALWAYS], 2029)).toHaveLength(1);
  });

  it("an intentionally empty profile saves at 0", () => {
    expect(steps([], [ALWAYS], 2030)).toEqual([[2030, 0, 0]]);
  });

  it("no pay at all reads the fallback rate", () => {
    expect(steps([row(1, 10, "15")], [{ ...ALWAYS, salary: 0 }], 2030)).toEqual(
      [[2030, FALLBACK_CONTRIBUTION_RATE, 1]],
    );
  });

  // 10% of 100,000 to June 30, 2031, then 5% of 140,000: 2031 saves 5,000 + 3,500 = 8,500 of
  // 120,000 of pay; from 2032, 7,000 of 140,000.
  it("a job change moves the saving to the next job's rows, each for its own months", () => {
    const held = [
      { job: job(10, "2015-01-01", "2031-06-30"), salary: 100_000 },
      { job: job(20, "2031-07-01", null), salary: 140_000 },
    ];
    const [y2030, y2031, y2032, ...more] = steps(
      [row(1, 10, "10"), row(2, 20, "5")],
      held,
      2034,
    );
    expect(y2030).toEqual([2030, 0.1, 1]);
    expect(y2031![0]).toBe(2031);
    expect(y2031![1]).toBeCloseTo(8_500 / 120_000, 10);
    expect(y2031![2]).toBe(2);
    expect(y2032).toEqual([2032, 0.05, 1]);
    expect(more).toEqual([]);
  });
});
