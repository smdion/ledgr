import type { CapPassed } from "@/lib/pure/contributions/contribution-caps";
import { ficaCapContext } from "@/lib/pure/contributions/irs-limits";
import {
  contributionPay,
  type Compensation,
} from "@/lib/pure/household/compensation";
import { sumHouseholdIncome } from "@/lib/pure/household/household-income";
import {
  incomeByView,
  type JobPayYear,
  paidByView,
  projectedEarnings,
} from "@/lib/pure/household/income-by-view";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import { checkBasis } from "@/lib/pure/paycheck/year-paydays";
import type { buildPaycheckInputForJob } from "@/lib/pure/paycheck/paycheck-input";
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

/** A person's year over their jobs; null figures for one with no job in it. */
export function personYear(jobs: readonly JobPayYear[]) {
  const any = jobs.length > 0;
  return {
    /** Every job's real year: what the return and the Taxes page read. */
    earnings: any
      ? sumHouseholdIncome(jobs.map((j) => j.yearEnd.earnings))
      : null,
    /** The Projected year of the jobs held today: what its income tax reads. */
    projectedEarnings: projectedEarnings(jobs),
    /** Pay and take-home in each view, bonus included. */
    income: any ? incomeByView(jobs) : null,
    /** The checks each view counts, line by line. */
    years: any ? paidByView(jobs) : null,
  };
}

/** The year of a person with a paycheck: the job shown (`shown`) and their others in the year. */
export function yearEarnings(
  activeJob: PaycheckYearJob,
  shown: { pay: JobPayYear; bonusUndated: boolean; periodsBeforeStart: number },
  others: {
    endedJobs: unknown[];
    jobs: JobPayYear[];
    undatedBonusEmployers: string[];
  },
) {
  // A job leaving this year whose bonus has no date: whether it's
  // paid before the last day isn't known, so it isn't counted.
  const bonusNotCounted = [
    ...(shown.bonusUndated ? [activeJob.employerName] : []),
    ...others.undatedBonusEmployers,
  ];
  // A job started this year with no job ended this year: its pay before the start isn't in
  // Ledgr. An ended job Paycheck can't price has its own note (`unpricedNotes`).
  const yearPayNote =
    shown.periodsBeforeStart > 0 && others.endedJobs.length === 0
      ? { startDate: String(activeJob.startDate).slice(0, 10) }
      : null;
  return {
    ...personYear([shown.pay, ...others.jobs]),
    /** Employers of jobs ending this tax year whose bonus has no date: left out of this
     *  year's income (it may be paid after the last day). */
    bonusNotCounted,
    /** Set when this person's year starts with the current job: pay before
     *  `startDate` isn't counted (no job ended this year). */
    yearPayNote,
  };
}
