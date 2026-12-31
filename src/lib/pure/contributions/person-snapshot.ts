import {
  type AccountCategory,
  getAccountTypeConfig,
  getLimitGroup,
} from "@/lib/config/account-types";
import {
  computeSiblingTotal,
  ficaCapContext,
  isEligibleForPriorYear,
  resolveIrsLimit,
  resolvePriorYearLimit,
} from "@/lib/pure/contributions/irs-limits";
import {
  type SalaryActiveMap,
  type SalaryProfileActiveMap,
  applyActiveBonusTerms,
  applyActiveSalary,
  contributionPay,
  countedPay,
  resolveCompensation,
} from "@/lib/pure/household/compensation";
import type { ContributionAccountInput } from "@/lib/pure/paycheck/paycheck.types";
import { findActiveJob } from "@/lib/pure/household/profiles";
import { roundToCents } from "@/lib/utils/math";
import { jobBonusPayday } from "@/lib/pure/paycheck/bonus-check";
import { bonusCheckContribution } from "@/lib/pure/paycheck/bonus";
import { toNumber } from "@/lib/utils/numbers";
import { jobCheckBasis } from "@/lib/pure/paycheck/paycheck-input";
import { checkShare } from "@/lib/pure/paycheck/year-paydays";
import { buildContribAccounts } from "@/lib/pure/contributions/paycheck-accounts";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type {
  LimitResolver,
  PersonContributionAccountsInput,
} from "@/lib/pure/contributions/person-snapshot.types";
import type { PerContributionData } from "@/lib/pure/contributions/summary.types";
import { personLimitCoverage, type CoverageHousehold } from "./limit-coverage";
import { heldLimit, othersOnLimit } from "./contribution-group";
import { isOnPersonCards } from "./row-pay";

export function personPay(
  salaryProfileActiveMap: SalaryProfileActiveMap,
  activeJob: { id: number },
  effectiveSalaryMap: SalaryActiveMap,
  person: { id: number },
  year: number,
) {
  const comp = countedPay(
    resolveCompensation(salaryProfileActiveMap, activeJob.id, year),
  );
  const personEntry = effectiveSalaryMap.get(person.id);
  const dbSalary = applyActiveSalary(
    person.id,
    comp.salary,
    effectiveSalaryMap,
  );
  const bonusTerms = applyActiveBonusTerms(personEntry, comp.terms);
  const pay = contributionPay(dbSalary, bonusTerms, comp.bonusOverride);
  return { pay, salary: pay.salary };
}

/** A regular check's gross pay less what payroll already takes from it (`payrollMoney` a year, the
 *  bonus check's left out). Null with no pay. */
export function roomPerCheck(
  job: { salary: number; payrollMoney: number },
  periodsPerYear: number,
): number | null {
  if (job.salary === 0) return null;
  return Math.max(0, (job.salary - job.payrollMoney) / periodsPerYear);
}

export function contributionAccountsFor<R extends ContributionAccountRow>({
  effectiveContributions: effectiveContribs,
  jobs,
  activeJob,
  person,
  pay,
  asOfDate,
  salary,
  periodsPerYear,
  limitsRecord,
  age,
  priorYearLimitsRecord,
}: PersonContributionAccountsInput<R>) {
  const ownRows = effectiveContribs.filter((c) =>
    isOnPersonCards(c, person.id, jobs, asOfDate),
  );
  const jobContributions = ownRows.filter(
    (c) => c.jobId !== null && c.jobId === activeJob?.id,
  );
  // A row with no job runs on the job Paycheck shows (rowPaySchedule), or on none.
  const shownJob = findActiveJob(jobs, person.id, asOfDate);
  const personalContributions =
    shownJob?.id === activeJob?.id
      ? ownRows.filter((c) => c.jobId === null)
      : [];

  // The day this year's bonus check is paid (null: no bonus date set).
  const bonusDate =
    activeJob && pay.bonusGross > 0
      ? jobBonusPayday(activeJob, asOfDate)
      : null;
  // A year of `checks` checks that pay `yearPay`. With no current job, no paycheck takes a
  // per-paycheck amount: it plans $0.
  const yearOf = (checks: number, yearPay: number) =>
    buildContribAccounts(
      jobContributions,
      personalContributions,
      yearPay,
      {
        periodsPerYear: activeJob ? checks : 0,
        salaryDivisor: checks,
        paydays: checks,
      },
      ficaCapContext(limitsRecord, person.dateOfBirth, asOfDate.getFullYear()),
      pay.bonusGross,
    );
  // A year at the job's rate, which the part of the year to come is a share of.
  const accounts = yearOf(periodsPerYear, salary);
  // The year on every payday it has (27 biweekly, in some years).
  const { paydays, salaryDivisor } = activeJob
    ? jobCheckBasis(activeJob, asOfDate)
    : { paydays: periodsPerYear, salaryDivisor: periodsPerYear };
  const onPaydays = yearOf(
    paydays,
    salary * checkShare(paydays, salaryDivisor),
  );
  const rawContribs = [...jobContributions, ...personalContributions];
  // The year's money: its paydays' checks plus what the bonus check takes.
  const yearAccounts = onPaydays.map((a) => ({
    ...a,
    annualContribution:
      a.annualContribution + bonusCheckContribution(a, pay.bonusGross),
  }));

  const resolveContributionLimit: LimitResolver = (type, coverage) =>
    resolveIrsLimit(type, age, coverage, limitsRecord);

  const resolveContributionPriorYearLimit: LimitResolver = (type, coverage) =>
    resolvePriorYearLimit(type, age, coverage, priorYearLimitsRecord);

  return {
    bonusDate,
    accounts,
    yearAccounts,
    rawContribs,
    resolveContributionLimit,
    resolveContributionPriorYearLimit,
  };
}

export function perContributionRows(
  rawContribs: ContributionAccountRow[],
  yearAccounts: ContributionAccountInput[], // the year's money, the bonus check's included
  resolveContributionLimit: LimitResolver,
  inPriorYearWindow: boolean,
  priorYear: number,
  resolveContributionPriorYearLimit: LimitResolver,
  household: CoverageHousehold,
) {
  type LimitData = Omit<PerContributionData, "employerMatch">;
  const perContribData: LimitData[] = rawContribs.map((rc, i) => {
    const annual = yearAccounts[i]!.annualContribution;
    const matchAnnual = yearAccounts[i]!.employerMatch;
    const group = getLimitGroup(rc.accountType as AccountCategory);
    // At the coverage the cap sizes the person's limit at (a spouse's Family included).
    const coverage = personLimitCoverage(rc.accountType, household);
    const limit =
      heldLimit([rc]) ?? resolveContributionLimit(rc.accountType, coverage);
    // The person's other group rows (match too when it counts), plus others' money on a shared limit.
    const siblingAnnualTotal = group
      ? computeSiblingTotal(
          rawContribs.map(({ accountType }, index) => ({
            ...yearAccounts[index]!,
            accountType,
          })),
          i,
          getAccountTypeConfig(rc.accountType as AccountCategory)
            .matchCountsTowardLimit,
        ) + othersOnLimit([rc])
      : 0;

    // Prior-year contribution tracking — only use amount if it's tagged for the correct year
    const rawPyAmount = toNumber(rc.priorYearContribAmount);
    const priorYearAmount =
      rc.priorYearContribYear === priorYear ? rawPyAmount : 0;
    let priorYearData: PerContributionData["priorYear"];
    const pyLimit = isEligibleForPriorYear(
      inPriorYearWindow,
      rc.accountType,
      priorYearAmount,
    )
      ? resolveContributionPriorYearLimit(rc.accountType, coverage)
      : null;
    if (pyLimit !== null) {
      priorYearData = {
        amount: priorYearAmount,
        limit: pyLimit,
        remaining: Math.max(0, pyLimit - priorYearAmount),
      };
    }

    return {
      contribId: rc.id,
      annualAmount: roundToCents(annual),
      employerMatchAnnual: roundToCents(matchAnnual),
      limit,
      siblingAnnualTotal: roundToCents(siblingAnnualTotal),
      limitGroup: group,
      priorYear: priorYearData,
    };
  });

  return { perContribData };
}
