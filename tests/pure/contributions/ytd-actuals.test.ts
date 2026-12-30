import type { ContributionMethod } from "@/lib/config/enum-values";
import { describe, it, expect } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { salaryEntry } from "../../helpers/salary-entry";
import {
  type KnownMoney,
  splitYtdActuals,
} from "@/lib/pure/contributions/ytd-actuals";
import {
  type AccountMoney,
  NOTHING,
} from "@/lib/pure/contributions/account-money-shares";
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
  firstCheckEarlyYear: null,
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

type SwitchedOff = Parameters<typeof splitYtdActuals>[1];

const recorded = (contributions: number, employerMatch = 0) => ({
  contributions,
  employerMatch,
  known: "recorded" as const,
});
/** Account 10 holds this much, none of it estimated unless given. */
const holds = (
  contributions: number,
  employerMatch = 0,
  estimated: AccountMoney = NOTHING,
): KnownMoney => ({
  accounts: new Map([
    [10, { money: { contributions, employerMatch }, estimated }],
  ]),
  unlinked: new Map(),
});

/** The split on the pay the cap pass gives these jobs, as the contribution summary runs it. */
function splitOnPay(
  rows: Parameters<typeof splitYtdActuals>[0],
  known: KnownMoney,
  over: {
    jobs?: readonly Omit<CapJob, "bonusMonth" | "bonusDayOfMonth">[];
    profile?: SalaryProfileActiveMap;
    whatIf?: SalaryActiveMap;
    switchedOff?: SwitchedOff;
  } = {},
) {
  const noBonus = { bonusMonth: null, bonusDayOfMonth: null };
  const jobs = (over.jobs ?? [JOB_1]).map((job) => ({ ...job, ...noBonus }));
  const household = {
    people: [1, 2].map((id) => ({ id, birthYear: 1985 })),
    limits: {},
    filingStatus: "MFJ",
    taxYear: AS_OF.getFullYear(),
    asOf: AS_OF,
    earnings: [],
  };
  const { jobPay } = capForRequestWithYearMoney(
    [],
    household,
    jobs,
    over.profile ?? salaryProfile,
    over.whatIf ?? noWhatIf,
  );
  return splitYtdActuals(
    rows,
    over.switchedOff ?? [],
    jobs,
    jobPay,
    AS_OF,
    known,
  );
}

describe("splitYtdActuals", () => {
  it("splits a shared account's money by each row's expected YTD", () => {
    // 6% and 4% of the same salary over the same checks: 60% / 40%.
    const { soFar } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "6" }),
        contrib({ id: 2, contributionValue: "4" }),
      ],
      holds(5000, 1000),
    );
    expect(soFar.get(1)).toEqual(recorded(3000, 600));
    expect(soFar.get(2)).toEqual(recorded(2000, 400));
  });

  it("keeps the split of 15% and 5% once the limit stops both", () => {
    // $24,500 in one account: three quarters and one quarter, though neither takes any more.
    const { soFar } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "15", cappedValue: 0 }),
        contrib({ id: 2, contributionValue: "5", cappedValue: 0 }),
      ],
      holds(24_500),
    );
    expect(soFar.get(1)).toEqual(recorded(18_375));
    expect(soFar.get(2)).toEqual(recorded(6_125));
  });

  it("weighs a non-percent row by its own annual amount over the same checks", () => {
    // 6% of $130,000 = $7,800/yr = $300 a check; $100 a check fixed: 3:1.
    const { soFar } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "6" }),
        contrib({
          id: 2,
          contributionMethod: "fixed_per_period" as const,
          contributionValue: "100",
        }),
      ],
      holds(4000, 1000),
    );
    expect(soFar.get(1)).toEqual(recorded(3000, 750));
    expect(soFar.get(2)).toEqual(recorded(1000, 250));
  });

  it("gives a job with no Salary Profile entry no expected YTD, not NaN", () => {
    // Job 9 has no entry in the active Salary Profile (no payPeriod): no
    // checks it can count, so its expected YTD is $0 and the matched row
    // takes the whole account.
    const unmatchedJob = {
      id: 9,
      personId: 1,
      payPeriod: undefined,
      anchorPayDate: undefined,
      startDate: "2020-01-01",
      endDate: null,
      isSpeculative: false,
      firstCheckEarlyYear: null,
    };
    const { soFar } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "5" }),
        contrib({
          id: 2,
          jobId: 9,
          contributionMethod: "fixed_per_period" as const,
          contributionValue: "500",
        }),
      ],
      holds(2500, 500),
      { jobs: [JOB_1, unmatchedJob] },
    );
    expect(soFar.get(1)).toEqual(recorded(2500, 500));
    expect(soFar.get(2)).toEqual(recorded(0));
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
      firstCheckEarlyYear: null,
    };
    const { soFar } = splitOnPay(
      [
        contrib({ id: 1, jobId: 2, contributionValue: "6" }),
        contrib({
          id: 2,
          jobId: 2,
          contributionMethod: "fixed_per_period" as const,
          contributionValue: "50",
        }),
      ],
      holds(300, 100),
      {
        jobs: [laterJob],
        profile: new Map([[2, salaryEntry({ salary: 90000 })]]),
      },
    );
    expect(soFar.get(1)).toEqual(recorded(150, 50));
    expect(soFar.get(2)).toEqual(recorded(150, 50));
  });

  it("gives every active row its money, a real $0 where its account has none", () => {
    const { soFar } = splitOnPay(
      [
        contrib({ id: 1, contributionValue: "6" }),
        contrib({ id: 2, isActive: false, contributionValue: "4" }),
        contrib({ id: 3, performanceAccountId: 11 }),
        contrib({ id: 4, jobId: null }),
      ],
      holds(1200),
    );
    expect(Object.fromEntries(soFar)).toEqual({
      1: recorded(1200),
      3: recorded(0),
      4: recorded(0),
    });
  });

  it("marks every share of an account that is partly estimated", () => {
    const { soFar } = splitOnPay(
      [contrib({ id: 1 }), contrib({ id: 2 })],
      holds(1000, 0, { contributions: 200, employerMatch: 0 }),
    );
    expect([...soFar.values()].map((m) => m.known)).toEqual([
      "estimated",
      "estimated",
    ]);
  });

  it("says a once-a-year amount isn't recorded until its account has money", () => {
    const rows = [
      contrib({ jobId: null, contributionMethod: "fixed_annual" as const }),
    ];
    expect(splitOnPay(rows, holds(0)).soFar.get(1)!.known).toBe("notRecorded");
    expect(splitOnPay(rows, holds(500)).soFar.get(1)).toEqual(recorded(500));
  });

  it("takes an unlinked row's money as given, and one nothing knows as not recorded", () => {
    const rows = [1, 2].map((id) =>
      contrib({ id, performanceAccountId: null }),
    );
    const estimate = {
      contributions: 1800,
      employerMatch: 0,
      known: "estimated" as const,
    };
    const { soFar, jobsOnCards } = splitOnPay(rows, {
      accounts: new Map(),
      unlinked: new Map([[1, estimate]]),
    });
    expect(soFar.get(1)).toEqual(estimate);
    expect(soFar.get(2)).toMatchObject({ known: "notRecorded" });
    expect([...jobsOnCards.person]).toEqual([1]);
  });

  it("leaves the money of an account nothing on pays into with its switched-off rows", () => {
    const off = (id: number) => ({
      id,
      jobId: 1,
      performanceAccountId: 10,
      paidBy: 1,
    });
    const { soFar, jobsOnCards } = splitOnPay([], holds(900, 100), {
      switchedOff: [off(5), off(6)],
    });
    expect(Object.fromEntries(soFar)).toEqual({
      5: recorded(450, 50),
      6: recorded(450, 50),
    });
    expect([...jobsOnCards.person]).toEqual([1]);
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
    const employee = (whatIf: SalaryActiveMap) => {
      const { soFar } = splitOnPay(
        [
          contrib({ id: 1 }),
          contrib({ id: 2, jobId: 3 }),
          { ...contrib({ id: 3, jobId: 4 }), personId: 2 },
        ],
        holds(3000),
        { jobs: [ended, current, other], profile, whatIf },
      );
      return [...soFar.values()].map((share) => share.contributions);
    };
    expect(employee(noWhatIf)).toEqual([0, 1500, 1500]);
    expect(employee(new Map([[1, { salary: 260000 }]]))).toEqual([
      0, 1781.25, 1218.75,
    ]);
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
        holds(1600),
        { jobs: [{ ...JOB_1, endDate }, other], profile },
      ).soFar.get(1)!.contributions;
    expect(endedShare("2025-01-31", 4)).toBe(300);
    expect(endedShare("2025-01-30", 4)).toBe(213.33);
    // Last year's job takes nothing, even where every row expects $0 and shares are equal.
    expect(endedShare("2024-12-31", 4)).toBe(0);
    expect(endedShare("2024-12-31", null)).toBe(0);
  });
});
