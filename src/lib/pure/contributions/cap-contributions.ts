/** The engine payload's contributions, capped at this year's limits. */
import {
  getAccountTypeConfig,
  type AccountCategory,
} from "@/lib/config/account-types";
import { aggregateContributionsByCategory } from "@/lib/pure/contributions/category-totals";
import { accountGroupLimits } from "@/lib/pure/contributions/contribution-caps";
import {
  capEffectiveContribs,
  type CapPassHousehold,
  type CapPassRow,
} from "@/lib/pure/contributions/cap-pass";
import type { ContributionRow } from "@/lib/pure/contributions/contribution-rows";
import { withLeftThisYear } from "@/lib/pure/contributions/cap-request";
import type { KnownYear } from "@/lib/pure/contributions/year-so-far";
import { isCountedRow } from "@/lib/pure/contributions/row-pay";
import type { CapJob, JobYearPay } from "@/lib/pure/contributions/job-year-pay";
import {
  type IrsLimitYears,
  yearIrsLimits,
} from "@/lib/pure/tax/stored-tax-year";
import { medicareStartMonth } from "@/lib/pure/household/medicare";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { calendarMonth, calendarYear } from "@/lib/utils/date";

/** A person as stored, as far as a limit reads them. */
type StoredPerson = {
  id: number;
  isPrimaryUser: boolean;
  dateOfBirth: string;
  medicareStart: string | null;
};

/** The stored people as the cap pass reads them, for this year and every projected one. */
export const capPeopleOf = (people: readonly StoredPerson[]) => {
  const primaryId = getPrimaryPerson(people)?.id;
  return people.map((p) => {
    const birthYear = calendarYear(p.dateOfBirth);
    return {
      id: p.id,
      birthYear,
      isPrimary: p.id === primaryId,
      medicareStart: medicareStartMonth({
        birthYear,
        birthMonth: calendarMonth(p.dateOfBirth),
        medicareStart: p.medicareStart,
      }),
    };
  });
};

/**
 * This year's active contribution rows, capped at the IRS limits, with
 * each limit group's household limit and the totals by category.
 */
export function capContributions<
  Row extends CapPassRow & Omit<ContributionRow, "accountType">,
>(
  irsLimitYears: IrsLimitYears,
  limitGrowthRate: number,
  people: readonly StoredPerson[],
  thisYearFiling: { status: string | null },
  asOf: Date,
  allContributions: readonly Row[],
  activeJobs: CapJob[],
  pay: {
    jobSalaries: JobYearPay[];
    endedThisYear: (JobYearPay & { job: CapJob })[];
  },
  /** The money in so far; absent: the plan's on the checks paid. */
  known?: KnownYear,
) {
  const { jobSalaries, endedThisYear } = pay;
  const currentYear = asOf.getFullYear();
  // IRS limits: this year's, as the projection's year 0 reads them.
  const limitsMap = yearIrsLimits(
    irsLimitYears,
    currentYear,
    limitGrowthRate,
  ).limits;

  // The IRS-limit cap pass runs on every set of effective rows (these and
  // each profile switch's), so every figure reads the capped value.
  const irsLimitPeople = capPeopleOf(people);
  // This year's caps follow this year's return (the household setting),
  // as the paycheck's do; the projection's brackets keep the profile's.
  const capFilingStatus = thisYearFiling.status ?? "";
  const capHousehold: CapPassHousehold = {
    people: irsLimitPeople,
    limits: limitsMap,
    filingStatus: capFilingStatus,
    taxYear: currentYear,
  };
  const capped = capEffectiveContribs(
    allContributions
      .filter((c) => isCountedRow(c, activeJobs, people))
      .map((c) => ({ ...c, accountType: c.accountType as AccountCategory })),
    { ...capHousehold, activeJobs, jobSalaries },
  );
  // A job starting or ending this year: each row's money left this year (engine year 0), after
  // the money already in through a job that ended this year (its rows count, never enter).
  const activeContribs = withLeftThisYear(
    capped,
    { ...capHousehold, asOf },
    activeJobs,
    jobSalaries,
    {
      pay: endedThisYear,
      rows: allContributions.filter((c) =>
        endedThisYear.some((e) => e.job.id === c.jobId),
      ),
      known,
    },
  );
  // Who holds which limited account, and each limit group's household
  // limit (every shared limit counted once): what the pages show, and what
  // the engine sizes limits from without specs.
  const irsLimitAccounts = activeContribs
    .filter((c) => getAccountTypeConfig(c.accountType).hasIrsLimit)
    .map((c) => ({
      personId: c.personId,
      ...(c.personId === null && { account: c.performanceAccountId }),
      accountType: c.accountType,
      hsaCoverageType: c.hsaCoverageType ?? null,
    }));
  const irsGroupLimits = Object.fromEntries(
    accountGroupLimits(irsLimitAccounts, {
      taxYear: currentYear,
      filingStatus: capFilingStatus,
      limits: limitsMap,
      people: irsLimitPeople.map((p) => ({ ...p, wages: null })),
    }),
  );
  // Aggregate contributions and employer match by category (shared helper — single pass)
  const {
    contribByCategory,
    employerMatchByCategory,
    retirementOnly: retirementContributionTotals,
  } = aggregateContributionsByCategory(
    activeContribs,
    activeJobs,
    jobSalaries,
    limitsMap,
  );

  return {
    limitsMap,
    irsLimitPeople,
    capHousehold,
    activeContribs,
    irsLimitAccounts,
    irsGroupLimits,
    contribByCategory,
    employerMatchByCategory,
    retirementContributionTotals,
  };
}
