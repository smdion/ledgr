import type { CapPassed } from "@/lib/pure/contributions/contribution-caps";
import { ficaCapContext } from "@/lib/pure/contributions/irs-limits";
import {
  contributionPay,
  type Compensation,
} from "@/lib/pure/household/compensation";
import { sumHouseholdIncome } from "@/lib/pure/household/household-income";
import {
  incomeByView,
  incomeThrough,
  type JobPayYear,
} from "@/lib/pure/household/income-by-view";
import { jobYearEarnings } from "@/lib/pure/paycheck/job-year-earnings";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { yearTotals } from "@/lib/pure/paycheck/year-totals";
import { checkBasis } from "@/lib/pure/paycheck/year-paydays";
import type { buildPaycheckInputForJob } from "@/lib/pure/paycheck/paycheck-input";
import type {
  BlendedAnnualTotals,
  ContributionAccountInput,
  DeductionLine,
} from "@/lib/pure/paycheck/paycheck.types";
import { buildContribAccounts } from "@/lib/pure/contributions/paycheck-accounts";
import type { PaycheckContributionRow } from "@/lib/pure/contributions/paycheck-contribution-row";
import type { PaycheckYearJob } from "@/lib/pure/paycheck/person-paycheck.types";

export function checkPaychecks(
  paycheckInput: ReturnType<typeof buildPaycheckInputForJob>,
  jobContributions: (PaycheckContributionRow & CapPassed)[],
  personalContributions: (PaycheckContributionRow & CapPassed)[],
  salary: number,
  limitsRecord: Record<string, number>,
  person: { dateOfBirth: string },
  pricedYear: number,
  bonusTerms: Parameters<typeof contributionPay>[1],
  comp: Compensation,
) {
  const paycheck = calculatePaycheck(paycheckInput);
  // The pay-stub check compares one real check — what payroll
  // actually deducts, the configured amounts — so a person over an
  // IRS limit gets that check figured on the configured rows.
  const configured = <T extends { cappedValue?: number }>(rows: T[]) =>
    rows.map(({ cappedValue: _capped, ...r }) => r);
  const paystubPaycheck = [...jobContributions, ...personalContributions].some(
    (c) => (c.cap?.overBy ?? 0) > 0,
  )
    ? calculatePaycheck({
        ...paycheckInput,
        contributionAccounts: buildContribAccounts(
          configured(jobContributions),
          configured(personalContributions),
          salary,
          checkBasis(paycheckInput),
          ficaCapContext(limitsRecord, person.dateOfBirth, pricedYear),
          contributionPay(salary, bonusTerms, comp.bonusOverride).bonusGross,
        ),
      })
    : paycheck;
  // The nominal formula figure, ignoring any current-year pin — lets
  // the UI show "target" (formula) alongside "actual" (resolved)
  // instead of only ever showing the resolved value.
  const fullFormulaBonusEstimate =
    paycheckInput.bonusOverride !== null
      ? calculatePaycheck({ ...paycheckInput, bonusOverride: null })
          .bonusEstimate
      : paycheck.bonusEstimate;

  return { paycheck, paystubPaycheck, fullFormulaBonusEstimate };
}

export function yearEarnings<P>(
  activeJob: PaycheckYearJob,
  paycheck: ReturnType<typeof calculatePaycheck>,
  divisor: number,
  salary: number,
  contributionAccounts: ContributionAccountInput[],
  deductions: DeductionLine[],
  otherJobYears: (
    person: P,
    shownJobId?: number,
  ) => {
    endedJobs: unknown[];
    jobs: JobPayYear[];
    undatedBonusEmployers: string[];
    withheld: { federal: number; fica: number };
  },
  person: P,
) {
  const year = yearTotals(paycheck.yearSchedule, 1, paycheck.periodsPerYear);
  // This person's year: every job they had in it, each for its checks inside the year (salary,
  // resolved bonus, pre-tax money, FICA wages) — what household tax and income figures read.
  const shown = jobYearEarnings({
    salary,
    divisor,
    paycheck,
    contributionAccounts,
    deductions,
  });
  const blendedAnnual: BlendedAnnualTotals = {
    gross: year.gross,
    federalWithholding: year.federal,
    ficaSS: year.ficaSS,
    ficaMedicare: year.ficaMedicare,
    preTaxDeductions: year.preTax,
    postTaxDeductions: year.postTax,
    netPay: year.net,
    blendedSalary: salary,
    segments: [
      {
        salary,
        periods: shown.checks,
        effectiveDate: null,
      },
    ],
  };

  const others = otherJobYears(person, activeJob.id);
  const { endedJobs, undatedBonusEmployers } = others;
  const jobs: JobPayYear[] = [
    {
      earnings: shown.earnings,
      soFar: incomeThrough(paycheck, paycheck.periodsElapsedYtd),
      isCurrent: true,
    },
    ...others.jobs,
  ];
  // A job leaving this year whose bonus has no date: whether it's
  // paid before the last day isn't known, so it isn't counted.
  const bonusNotCounted = [
    ...(paycheck.bonusUndated && paycheck.bonusAfterEnd
      ? [activeJob.employerName]
      : []),
    ...undatedBonusEmployers,
  ];
  const earnings =
    jobs.length > 1
      ? sumHouseholdIncome(jobs.map((j) => j.earnings))
      : shown.earnings;
  // A job started this year with no job ended this year: its pay before the start isn't in
  // Ledgr. An ended job Paycheck can't price has its own note (`unpricedNotes`).
  const yearPayNote =
    paycheck.periodsBeforeStart > 0 && endedJobs.length === 0
      ? { startDate: String(activeJob.startDate).slice(0, 10) }
      : null;

  return {
    blendedAnnual,
    earnings,
    income: incomeByView(jobs),
    otherJobsWithheld: others.withheld,
    bonusNotCounted,
    yearPayNote,
  };
}
