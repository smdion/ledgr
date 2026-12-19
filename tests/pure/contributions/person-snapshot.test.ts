/**
 * contributionAccountsFor takes its figures by name. Several share a type
 * (salary and total compensation, this year's and last year's limits, age
 * and periods per year): each is given a distinct value here, so reading
 * one in another's place moves a figure. Invented household: one person,
 * age 52, a 401(k) on their job and an IRA of their own.
 */
import { describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import { contributionAccountsFor } from "@/lib/pure/contributions/person-snapshot";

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
  allocationPriority: 0,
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
    totalCompensation: 125000,
    age: 52,
    priorYearLimitsRecord: lastYear,
    ...over,
  });

describe("contributionAccountsFor reads each figure from its own field", () => {
  it("salary sizes the contribution; total compensation is the rate's base", () => {
    const { accounts, result } = snapshot();
    expect(accounts[0]!.annualContribution).toBe(10000);
    // (10,000 + 6,000) of 125,000 total compensation, not of salary.
    const rates = Object.values(result.groupRatesExMatch);
    expect(rates).toContainEqual(expect.closeTo(16000 / 125000, 5));
    expect(rates).not.toContainEqual(expect.closeTo(16000 / 100000, 5));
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
});

describe("contributionAccountsFor for a person with no current job", () => {
  const noJob = {
    jobs: [{ ...job, endDate: "2026-02-13" }],
    activeJob: null,
    pay: { salary: 0, bonusGross: 0 },
    salary: 0,
    totalCompensation: 0,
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
