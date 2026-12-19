import {
  type AccountCategory,
  getAccountTypeConfig,
  getLimitGroup,
} from "@/lib/config/account-types";
import { calculateContributions } from "@/lib/pure/contributions/contribution-totals";
import type { ContributionInput } from "@/lib/pure/contributions/contribution.types";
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
import { roundToCents } from "@/lib/utils/math";
import { jobBonusPayday } from "@/lib/pure/paycheck/bonus-check";
import { bonusCheckContribution } from "@/lib/pure/paycheck/bonus";
import { toNumber } from "@/lib/utils/numbers";
import { buildContribAccounts } from "@/lib/pure/contributions/paycheck-accounts";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { PersonContributionAccountsInput } from "@/lib/pure/contributions/person-snapshot.types";
import type { PerContributionData } from "@/lib/pure/contributions/summary.types";
import { personLimitCoverage, type CoverageHousehold } from "./limit-coverage";
import { othersOnLimit } from "./contribution-group";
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
  const totalCompensation = dbSalary + pay.bonusGross;
  return { dbSalary, pay, salary: pay.salary, totalCompensation };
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
  totalCompensation,
  age,
  priorYearLimitsRecord,
}: PersonContributionAccountsInput<R>) {
  const ownRows = effectiveContribs.filter((c) =>
    isOnPersonCards(c, person.id, jobs, asOfDate),
  );
  const jobContributions = ownRows.filter((c) => c.jobId !== null);
  const personalContributions = ownRows.filter((c) => c.jobId === null);

  // The day this year's bonus check is paid (null: no bonus date set).
  const bonusDate =
    activeJob && pay.bonusGross > 0
      ? jobBonusPayday(activeJob, asOfDate)
      : null;
  // With no current job, no paycheck takes a per-paycheck amount: it plans $0.
  const checks = activeJob ? periodsPerYear : 0;
  const accounts = buildContribAccounts(
    jobContributions,
    personalContributions,
    salary,
    { periodsPerYear: checks, salaryDivisor: periodsPerYear },
    ficaCapContext(limitsRecord, person.dateOfBirth, asOfDate.getFullYear()),
    pay.bonusGross,
  );
  const rawContribs = [...jobContributions, ...personalContributions];
  const input: ContributionInput = {
    annualSalary: salary,
    totalCompensation,
    // The year's money: regular checks plus what the bonus check takes.
    contributionAccounts: accounts.map((a) => ({
      ...a,
      annualContribution:
        a.annualContribution + bonusCheckContribution(a, pay.bonusGross),
    })),
    limits: limitsRecord,
    asOfDate,
  };

  const resolveContributionLimit = (
    accountType: string,
    hsaCoverageType: string | null,
  ): number => resolveIrsLimit(accountType, age, hsaCoverageType, limitsRecord);

  const resolveContributionPriorYearLimit = (
    accountType: string,
    hsaCoverageType: string | null,
  ): number | null =>
    resolvePriorYearLimit(
      accountType,
      age,
      hsaCoverageType,
      priorYearLimitsRecord,
    );

  return {
    bonusDate,
    accounts,
    yearAccounts: input.contributionAccounts,
    rawContribs,
    result: calculateContributions(input),
    resolveContributionLimit,
    resolveContributionPriorYearLimit,
  };
}

export function perContributionRows(
  rawContribs: ContributionAccountRow[],
  yearAccounts: ContributionAccountInput[], // the year's money, the bonus check's included
  resolveContributionLimit: (
    accountType: string,
    hsaCoverageType: string | null,
  ) => number,
  inPriorYearWindow: boolean,
  priorYear: number,
  resolveContributionPriorYearLimit: (
    accountType: string,
    hsaCoverageType: string | null,
  ) => number | null,
  household: CoverageHousehold,
) {
  const perContribData: PerContributionData[] = rawContribs.map((rc, i) => {
    const annual = yearAccounts[i]!.annualContribution;
    const matchAnnual = yearAccounts[i]!.employerMatch;
    const group = getLimitGroup(rc.accountType as AccountCategory);
    // At the coverage the cap sizes the person's limit at (a spouse's Family included).
    const coverage = personLimitCoverage(rc.accountType, household);
    const limit = resolveContributionLimit(rc.accountType, coverage);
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
