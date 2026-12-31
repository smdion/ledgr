/**
 * contributionAccountsFor takes its figures by name. Several share a type
 * (this year's and last year's limits, age
 * and periods per year): each is given a distinct value here, so reading
 * one in another's place moves a figure. Invented household: one person,
 * age 52, a 401(k) on their job and an IRA of their own.
 */
import { describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import { contributionAccountsFor } from "@/lib/pure/contributions/person-snapshot";
import { shippedLimits } from "../../helpers/tax-data";

const base: ContributionAccountRow = {
  capPassed: true,
  id: 1,
  personId: 1,
  jobId: 10,
  accountType: "401k",
  parentCategory: "Retirement",
  subType: null,
  label: null,
  contributionMethod: "percent_of_salary",
  contributionValue: "10",
  taxTreatment: "pre_tax",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMatchRate: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  isPayrollDeducted: null,
  fromBonus: false,
  ownership: "individual",
  isActive: true,
  performanceAccountId: null,
  targetAnnual: null,
  priorYearContribAmount: "0",
  priorYearContribYear: null,
};
const ira: ContributionAccountRow = {
  ...base,
  id: 2,
  jobId: null,
  accountType: "ira",
  contributionMethod: "fixed_annual",
  contributionValue: "6000",
  isPayrollDeducted: false,
};

const thisYear = {
  "401k_employee_limit": 23500,
  "401k_catchup_limit": 7500,
  ira_limit: 7000,
  ira_catchup_limit: 1000,
};
const lastYear = {
  "401k_employee_limit": 23000,
  "401k_catchup_limit": 7000,
  ira_limit: 6500,
  ira_catchup_limit: 900,
};

const job = {
  id: 10,
  personId: 1,
  bonusMonth: null,
  bonusDayOfMonth: null,
  payPeriod: "biweekly" as const,
  anchorPayDate: "2026-01-02",
  startDate: "2020-01-01",
  endDate: null,
  isSpeculative: false,
  firstCheckEarlyYear: null,
};

type Input = Parameters<typeof contributionAccountsFor>[0];
const snapshot = (over: Partial<Input> = {}) =>
  contributionAccountsFor({
    effectiveContributions: [base, ira],
    jobs: [job],
    activeJob: job,
    person: { id: 1, dateOfBirth: "1974-06-01" },
    pay: { salary: 100000, bonusGross: 0 },
    asOfDate: payCalendarDayOf("2026-06-15"),
    salary: 100000,
    periodsPerYear: 26,
    limitsRecord: thisYear,
    age: 52,
    priorYearLimitsRecord: lastYear,
    ...over,
  });

describe("contributionAccountsFor reads each figure from its own field", () => {
  it("salary sizes the contribution", () => {
    const { accounts } = snapshot();
    expect(accounts.map((a) => a.annualContribution)).toEqual([10000, 6000]);
  });

  it("periods per year sizes the per-check amount", () => {
    const { accounts } = snapshot();
    expect(accounts[0]!.perPeriodContribution).toBeCloseTo(10000 / 26, 2);
  });

  it("this year's limits (with the age's catch-up) and last year's stay apart", () => {
    const { resolveContributionLimit, resolveContributionPriorYearLimit } =
      snapshot();
    expect(resolveContributionLimit("401k", null)).toBe(23500 + 7500);
    expect(resolveContributionLimit("ira", null)).toBe(7000 + 1000);
    expect(resolveContributionPriorYearLimit("ira", null)).toBe(6500 + 900);
  });

  it("splits the job's rows from the person's own", () => {
    const { rawContribs } = snapshot();
    expect(rawContribs.map((c) => c.id)).toEqual([1, 2]);
  });

  it("gives a second job held today its own rows, and the person's own to the first", () => {
    const second = { ...job, id: 11, startDate: "2025-01-01" };
    const rows = [base, ira, { ...base, id: 3, jobId: second.id }];
    const idsOn = (activeJob: typeof job) =>
      snapshot({
        effectiveContributions: rows,
        jobs: [job, second],
        activeJob,
      }).rawContribs.map((c) => c.id);
    expect(idsOn(job)).toEqual([1, 2]);
    expect(idsOn(second)).toEqual([3]);
  });
});

describe("contributionAccountsFor in a year of 27 paydays (from January 1, 2026)", () => {
  // 100,000 ÷ 26 = 3,846.15 a check, 103,846.15 over 27.
  const paid27 = { ...job, anchorPayDate: "2026-01-01" };
  const yearOf = (row: Partial<ContributionAccountRow>) => {
    const { yearAccounts } = snapshot({
      jobs: [paid27],
      activeJob: paid27,
      effectiveContributions: [{ ...base, ...row }],
      limitsRecord: shippedLimits(2026),
    });
    const { annualContribution, employerMatch } = yearAccounts[0]!;
    return { annualContribution, employerMatch };
  };

  it("a percent held to the limit: the year is the limit, not 26/27 of it", () => {
    // 24,500 over 103,846.15 of pay is 23.5926%. Half of it is matched, on at most 6% of pay:
    // 6,230.77 × 50% = 3,115.38.
    const money = yearOf({
      contributionValue: "30",
      cappedValue: (24_500 / ((100_000 / 26) * 27)) * 100,
      employerMatchType: "percent_of_contribution",
      employerMatchValue: "50",
      employerMaxMatchPct: "0.06",
    });
    expect(money.annualContribution).toBeCloseTo(24_500, 2);
    expect(money.employerMatch).toBeCloseTo(3_115.38, 2);
  });

  it("$100 a check: 2,700; $6,000 a year stays 6,000", () => {
    const each = yearOf({
      contributionMethod: "fixed_per_period",
      contributionValue: "100",
    });
    expect(each.annualContribution).toBe(2_700);
    const yearly = yearOf({
      contributionMethod: "fixed_annual",
      contributionValue: "6000",
    });
    expect(yearly.annualContribution).toBe(6_000);
  });
});

describe("contributionAccountsFor for a person with no current job", () => {
  const noJob = {
    jobs: [{ ...job, endDate: "2026-02-13" }],
    activeJob: null,
    pay: { salary: 0, bonusGross: 0 },
    salary: 0,
  };
  const yearly = (over: Partial<Input>) =>
    snapshot(over).accounts.map((a) => [a.id, a.annualContribution]);

  it("keeps their own yearly amount, and leaves out the ended job's", () => {
    expect(yearly(noJob)).toEqual([[2, 6000]]);
  });

  it("plans $0 for an amount per paycheck or a percent of pay", () => {
    const own = (
      id: number,
      contributionMethod: typeof ira.contributionMethod,
    ) => ({
      ...ira,
      id,
      contributionMethod,
      contributionValue: "5",
    });
    const rows = [own(3, "fixed_per_period"), own(4, "percent_of_salary")];
    expect(yearly({ ...noJob, effectiveContributions: rows })).toEqual([
      [3, 0],
      [4, 0],
    ]);
  });

  it("leaves out their own when a current job's pay is unknown", () => {
    const jobs = [{ ...job, payPeriod: undefined }];
    expect(yearly({ ...noJob, jobs })).toEqual([]);
  });
});
