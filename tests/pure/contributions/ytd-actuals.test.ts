import type { ContributionMethod } from "@/lib/config/enum-values";
import { describe, it, expect } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { salaryEntry } from "../../helpers/salary-entry";
import { splitYtdActuals } from "@/lib/pure/contributions/ytd-actuals";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import type {
  SalaryActiveMap,
  SalaryProfileActiveMap,
} from "@/lib/pure/household/compensation";

// Invented household: one person, job 1 paid biweekly since 2020 at
// $130,000 under the active Salary Profile.
const AS_OF = payCalendarDayOf("2025-07-01");

const JOB_1 = {
  id: 1,
  personId: 1,
  payPeriod: "biweekly" as const,
  anchorPayDate: "2025-01-03",
  startDate: "2020-01-01",
  endDate: null,
  isSpeculative: false,
};

const salaryProfile: SalaryProfileActiveMap = new Map([
  [1, salaryEntry({ salary: 130000 })],
]);
const noWhatIf: SalaryActiveMap = new Map();

function contrib(
  overrides: Partial<{
    id: number;
    isActive: boolean;
    jobId: number | null;
    performanceAccountId: number | null;
    contributionMethod: ContributionMethod;
    contributionValue: string | number;
    cappedValue: number;
  }>,
) {
  return {
    id: 1,
    isActive: true,
    jobId: 1,
    personId: 1,
    ownership: "individual" as const,
    performanceAccountId: 10,
    accountType: "401k",
    contributionMethod: "percent_of_salary" as const,
    contributionValue: "6",
    ...overrides,
  };
}

/** The split on the pay the cap pass gives these jobs, as the contribution summary runs it. */
function splitOnPay(
  rows: Parameters<typeof splitYtdActuals>[0],
  unpaidBonusJobs: readonly Omit<CapJob, "bonusMonth" | "bonusDayOfMonth">[],
  profile: SalaryProfileActiveMap,
  whatIf: SalaryActiveMap,
  asOf: typeof AS_OF,
  actuals: Parameters<typeof splitYtdActuals>[4],
) {
  const noBonus = { bonusMonth: null, bonusDayOfMonth: null };
  const jobs = unpaidBonusJobs.map((job) => ({ ...job, ...noBonus }));
  const household = {
    people: [1, 2].map((id) => ({ id, birthYear: 1985 })),
    limits: {},
    filingStatus: "MFJ",
    taxYear: asOf.getFullYear(),
    asOf,
    earnings: [],
  };
  const { jobPay } = capForRequestWithYearMoney(
    [],
    household,
    jobs,
    profile,
    whatIf,
  );
  return splitYtdActuals(rows, jobs, jobPay, asOf, actuals);
}

describe("splitYtdActuals", () => {
  it("splits a shared account's actuals by each row's expected YTD", () => {
    // 6% and 4% of the same salary over the same checks: 60% / 40%.
    const { contributionActualMap } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "6" }),
        contrib({ id: 2, contributionValue: "4" }),
      ],
      [JOB_1],
      salaryProfile,
      noWhatIf,
      AS_OF,
      new Map([[10, { contributions: 5000, employerMatch: 1000 }]]),
    );
    expect(contributionActualMap.get(1)).toEqual({
      contributions: 3000,
      employerMatch: 600,
    });
    expect(contributionActualMap.get(2)).toEqual({
      contributions: 2000,
      employerMatch: 400,
    });
  });

  it("weighs a non-percent row by its own annual amount over the same checks", () => {
    // 6% of $130,000 = $7,800/yr = $300 a check; $100 a check fixed: 3:1.
    const { contributionActualMap } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "6" }),
        contrib({
          id: 2,
          contributionMethod: "fixed_per_period" as const,
          contributionValue: "100",
        }),
      ],
      [JOB_1],
      salaryProfile,
      noWhatIf,
      AS_OF,
      new Map([[10, { contributions: 4000, employerMatch: 1000 }]]),
    );
    expect(contributionActualMap.get(1)).toEqual({
      contributions: 3000,
      employerMatch: 750,
    });
    expect(contributionActualMap.get(2)).toEqual({
      contributions: 1000,
      employerMatch: 250,
    });
  });

  it("gives a job with no Salary Profile entry no expected YTD, not NaN", () => {
    // Job 9 has no entry in the active Salary Profile (no payPeriod): no
    // checks it can count, so its expected YTD is $0 and the matched row
    // takes the whole actual.
    const unmatchedJob = {
      id: 9,
      personId: 1,
      payPeriod: undefined,
      anchorPayDate: undefined,
      startDate: "2020-01-01",
      endDate: null,
      isSpeculative: false,
    };
    const { contributionActualMap } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "5" }),
        contrib({
          id: 2,
          jobId: 9,
          contributionMethod: "fixed_per_period" as const,
          contributionValue: "500",
        }),
      ],
      [JOB_1, unmatchedJob],
      salaryProfile,
      noWhatIf,
      AS_OF,
      new Map([[10, { contributions: 2500, employerMatch: 500 }]]),
    );
    expect(contributionActualMap.get(1)).toEqual({
      contributions: 2500,
      employerMatch: 500,
    });
    expect(contributionActualMap.get(2)).toEqual({
      contributions: 0,
      employerMatch: 0,
    });
  });

  it("splits equally when every row feeding an account expects $0", () => {
    // Job 2 starts later this year: none of its checks have been paid, so
    // both its rows expect $0 YTD. The split is equal, not 0/0.
    const laterJob = {
      id: 2,
      personId: 1,
      payPeriod: "biweekly" as const,
      anchorPayDate: null,
      startDate: "2025-09-05",
      endDate: null,
      isSpeculative: false,
    };
    const profile: SalaryProfileActiveMap = new Map([
      [2, salaryEntry({ salary: 90000 })],
    ]);
    const { contributionActualMap } = splitOnPay(
      [
        contrib({ id: 1, jobId: 2, contributionValue: "6" }),
        contrib({
          id: 2,
          jobId: 2,
          contributionMethod: "fixed_per_period" as const,
          contributionValue: "50",
        }),
      ],
      [laterJob],
      profile,
      noWhatIf,
      AS_OF,
      new Map([[10, { contributions: 300, employerMatch: 100 }]]),
    );
    expect(contributionActualMap.get(1)).toEqual({
      contributions: 150,
      employerMatch: 50,
    });
    expect(contributionActualMap.get(2)).toEqual({
      contributions: 150,
      employerMatch: 50,
    });
  });

  it("leaves out inactive rows and accounts with no actuals", () => {
    const { contributionActualMap } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "6" }),
        contrib({ id: 2, isActive: false, contributionValue: "4" }),
        contrib({ id: 3, performanceAccountId: 11 }),
      ],
      [JOB_1],
      salaryProfile,
      noWhatIf,
      AS_OF,
      new Map([[10, { contributions: 1200, employerMatch: 0 }]]),
    );
    expect(contributionActualMap.get(1)).toEqual({
      contributions: 1200,
      employerMatch: 0,
    });
    expect(contributionActualMap.has(2)).toBe(false);
    expect(contributionActualMap.has(3)).toBe(false);
  });

  it("gives no figures for an account with no money, and a real $0 share beside money", () => {
    const rows = [contrib({ id: 1 }), contrib({ id: 2, jobId: null })];
    const shares = (contributions: number) =>
      splitOnPay(
        rows,
        [JOB_1],
        salaryProfile,
        noWhatIf,
        AS_OF,
        new Map([[10, { contributions, employerMatch: 0 }]]),
      ).contributionActualMap;
    expect(shares(0).size).toBe(0);
    expect(shares(900).get(2)).toEqual({ contributions: 0, employerMatch: 0 });
  });

  it("a What-If salary moves only the person's current job, not an ended one", () => {
    // Job 1 ended in March after 7 checks; job 3 is current, with 6 checks paid. Person 2's job
    // 4 has paid 13: 13 of 26 parts are theirs. A $260,000 What-If doubles job 3's parts alone:
    // 13 of 32. Person 1's current row also holds the ended job's share.
    const ended = { ...JOB_1, endDate: "2025-03-31" };
    const current = { ...JOB_1, id: 3, startDate: "2025-04-01" };
    const other = { ...JOB_1, id: 4, personId: 2 };
    const profile: SalaryProfileActiveMap = new Map(
      [1, 3, 4].map((id) => [id, salaryEntry({ salary: 130000 })]),
    );
    const whatIf: SalaryActiveMap = new Map([[1, { salary: 260000 }]]);
    const split = (map: SalaryActiveMap) =>
      splitOnPay(
        [
          contrib({ id: 1 }),
          contrib({ id: 2, jobId: 3 }),
          { ...contrib({ id: 3, jobId: 4 }), personId: 2 },
        ],
        [ended, current, other],
        profile,
        map,
        AS_OF,
        new Map([[10, { contributions: 3000, employerMatch: 0 }]]),
      ).contributionActualMap;
    const employee = (map: SalaryActiveMap) =>
      [...split(map).values()].map((share) => share.contributions);
    expect(employee(noWhatIf)).toEqual([0, 1500, 1500]);
    expect(employee(whatIf)).toEqual([0, 1781.25, 1218.75]);
  });

  it("counts an ended job's checks through its last day, and none for one ended last year", () => {
    // Paydays Jan 3, 17 and 31, 2025. The Jan 31 check counts only when the job is still held
    // that day: 3 checks beside person 2's 13, or 2 beside them.
    const other = { ...JOB_1, id: 4, personId: 2 };
    const profile: SalaryProfileActiveMap = new Map(
      [1, 4].map((id) => [id, salaryEntry({ salary: 130000 })]),
    );
    const endedShare = (endDate: string, otherJobId: number | null) =>
      splitOnPay(
        [
          contrib({ id: 1 }),
          { ...contrib({ id: 2, jobId: otherJobId }), personId: 2 },
        ],
        [{ ...JOB_1, endDate }, other],
        profile,
        noWhatIf,
        AS_OF,
        new Map([[10, { contributions: 1600, employerMatch: 0 }]]),
      ).contributionActualMap.get(1)?.contributions;
    expect(endedShare("2025-01-31", 4)).toBe(300);
    expect(endedShare("2025-01-30", 4)).toBe(213.33);
    // Last year's job takes nothing, even where every row expects $0 and shares are equal.
    expect(endedShare("2024-12-31", 4)).toBeUndefined();
    expect(endedShare("2024-12-31", null)).toBeUndefined();
  });
});
