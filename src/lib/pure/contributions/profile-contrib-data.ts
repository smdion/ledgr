/** A resolved contribution profile as the engine reads it. */

import { safeDivide, roundToCents, sumBy } from "@/lib/utils/math";
import type {
  ContributionSpec,
  RetirementContributionSlice,
} from "@/lib/pure/engine/types";
import {
  type AccountCategory,
  getAllCategories,
  isEmployerPlanType,
} from "@/lib/config/account-types";
import type { AccountOwnership } from "@/lib/config/enum-values";
import { type CapPassed, computeValue } from "./contribution-caps";
import { specEmployer } from "./annual-additions";
import { fractionFromPercent } from "./contribution-amount";
import { resolveOwnerName } from "@/lib/utils/resolve-owner";
import {
  jobPayFor,
  annualContributionWithBonus,
  bringsMoneyIn,
  type ContributionRow,
} from "./contribution-rows";
import { rowPaySchedule } from "./row-pay";
import { aggregateContributionsByCategory } from "./category-totals";
import { configuredFields, maximizePart, partYearFields } from "./cap-request";
import { byAccount, specAccountOf } from "./spec-account";
import type { RowPay } from "./year-job-shares";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";

/** Context needed from the main buildEnginePayload for spec building. */
type ProfileContributionContext = {
  perfCategoryMap: Map<number, string>;
  perfRetirementBehaviorMap: Map<number, string>;
  perfContributionScalingMap: Map<number, string>;
  personNameById: Map<number, string>;
  splitYear?: Parameters<typeof partYearFields>[1];
  /** This year's IRS limits (the employer match's 401(a)(17)). */
  limits: Readonly<Record<string, number>>;
};

/** Result of building engine contribution data from a resolved profile. */
type ProfileContributionData = {
  contributionSpecs: ContributionSpec[];
  baseYearContributions: Record<AccountCategory, number>;
  baseYearEmployerMatch: Record<AccountCategory, number>;
  employerMatchRateByCategory: Record<AccountCategory, number>;
  /** Base-year amounts and match rates over retirement money only. */
  retirementOnly: RetirementContributionSlice;
  totalCompensation: number;
  /** Ids of rows that read $0 for want of pay this year (noPayThisYear), out of the category
   *  totals; an `incomplete` one is out of contributionSpecs too. */
  incompleteAccountIds: number[];
};

/** Minimal contribution row shape needed by buildProfileContribData. */
type ContributionInputRow = {
  id: number;
  personId: number | null;
  jobId: number | null;
  accountType: AccountCategory;
  subType: string | null;
  label?: string | null;
  parentCategory?: string | null;
  contributionMethod: ContributionRow["contributionMethod"] | null;
  contributionValue: string | number | null;
  taxTreatment: string | null;
  employerMatchType: ContributionRow["employerMatchType"];
  employerMatchValue: string | number | null;
  employerMatchRate?: string | number | null;
  employerMaxMatchPct: string | number | null;
  /** Paid through payroll; null/absent = when it has a job. */
  isPayrollDeducted?: boolean | null;
  /** Also taken from bonus checks (Contribution Profile election). */
  fromBonus: boolean | undefined;
  performanceAccountId: number | null;
  targetAnnual?: string | number | null;
  allocationPriority: number;
  ownership: AccountOwnership;
  hsaCoverageType?: string | null;
  /** Set by the IRS-limit cap pass; calculations read computeValue(c). */
  cappedValue?: number;
  partYear?: ContributionSpec["partYear"];
  /** A job other than its person's last that ends in the retirement year stops there (capOnYearJobs). */
  retirementBehavior?: "stops_at_owner_retirement";
  /** The part of the year its job is held, which its amounts are at (capOnYearJobs). */
  yearShare?: number;
  /** Auto Maximize: the projection fills the row's room after year 0. */
  autoMaximize?: boolean | null;
};

/**
 * Engine contribution data (specs, employer match, base-year amounts) from a resolved
 * contribution profile, for each profile-switch year.
 */
export function buildProfileContribData(
  activeContributions: (ContributionInputRow & CapPassed)[],
  activeJobs: { id: number; personId: number; payPeriod: string | undefined }[],
  jobSalaries: {
    job: { id: number; personId: number };
    salary: number;
    bonusGross?: number;
    totalComp: number;
    limitPay?: number;
    ownRowsOnly?: true;
  }[],
  ctx: ProfileContributionContext,
  /** The pay the rates are a share of, in a plan year; absent: each job's in `jobSalaries`. */
  yearPay?: Pick<RowPay, "total" | "byPerson">,
): ProfileContributionData {
  // salary: base; bonusGross: the bonus (an account takes its share when fromBonus); totalComp:
  // with the bonus, for the rates.
  const payOf = (personId: number) =>
    yearPay
      ? (yearPay.byPerson.get(personId) ?? 0)
      : sumBy(
          jobSalaries.filter((x) => x.job.personId === personId),
          (x) => x.totalComp,
        );
  const totalCompensation =
    yearPay?.total ?? sumBy(jobSalaries, (js) => js.totalComp);
  const others = jobSalaries.filter((js) => js.ownRowsOnly);
  const isOther = new Set(others.map((js) => js.job.id));
  const ownJobs = activeJobs.filter((j) => !isOther.has(j.id));

  // Aggregate contributions and employer match by category
  const contributionRows: (ContributionRow & CapPassed)[] =
    activeContributions.map((c) => ({
      id: c.id,
      personId: c.personId,
      jobId: c.jobId,
      performanceAccountId: c.performanceAccountId,
      accountType: c.accountType,
      subType: c.subType,
      label: c.label ?? null,
      parentCategory: c.parentCategory ?? "",
      contributionMethod: c.contributionMethod ?? "percent_of_salary",
      contributionValue: String(c.contributionValue ?? "0"),
      cappedValue: c.cappedValue,
      capPassed: c.capPassed,
      taxTreatment: c.taxTreatment ?? "pre_tax",
      employerMatchType: c.employerMatchType,
      employerMatchValue: c.employerMatchValue
        ? String(c.employerMatchValue)
        : null,
      employerMatchRate: c.employerMatchRate,
      employerMaxMatchPct: c.employerMaxMatchPct
        ? String(c.employerMaxMatchPct)
        : null,
      isPayrollDeducted: c.isPayrollDeducted,
      fromBonus: c.fromBonus,
      ownership: c.ownership,
    }));

  const {
    contribByCategory,
    employerMatchByCategory,
    employerMatchById,
    retirementOnly,
    incompleteAccountIds: aggregationIncompleteIds,
  } = aggregateContributionsByCategory(
    contributionRows,
    activeJobs,
    jobSalaries.map((js) => ({
      job: { id: js.job.id, personId: js.job.personId },
      salary: js.salary,
      bonusGross: js.bonusGross,
      ownRowsOnly: js.ownRowsOnly,
    })),
    ctx.limits,
  );

  // Employer match rates (fraction of total compensation)
  const matchRates = (match: Record<AccountCategory, number>) =>
    Object.fromEntries(
      getAllCategories().map((cat) => [
        cat,
        totalCompensation > 0 ? match[cat] / totalCompensation : 0,
      ]),
    ) as Record<AccountCategory, number>;
  const employerMatchRateByCategory = matchRates(employerMatchByCategory);

  // Per-account specs. An account rowPaySchedule finds incomplete is dropped
  // and reported in specBuilderIncompleteIds instead.
  const specBuilderIncompleteIds: number[] = [];
  const contributionSpecs: ContributionSpec[] = activeContributions
    .filter((c) => bringsMoneyIn(c, employerMatchById.get(c.id)!))
    .map((c): ContributionSpec | null => {
      const cat = c.accountType;
      const cv = computeValue(c);
      const method = (c.contributionMethod ??
        "percent_of_salary") as ContributionSpec["method"];
      let value: number;
      let baseAnnual: number;
      let periodsPerYear: number | undefined;

      const schedule = rowPaySchedule(c, c.jobId ? activeJobs : ownJobs);
      if (schedule.incomplete) {
        specBuilderIncompleteIds.push(c.id);
        return null;
      }
      let salaryFraction = 1;
      const js = jobPayFor(c, jobSalaries);
      const personTotal = js ? payOf(js.job.personId) : 0;
      let personPayShare: number | undefined;
      if (method === "percent_of_salary") {
        value = fractionFromPercent(cv);
        // The pay this rate applies to (salary, plus the bonus when its check carries this
        // contribution) as a share of total pay, so it grows with salary in the engine.
        const pay = js
          ? safeDivide(annualContributionWithBonus(c, js, 1), value, js.salary)
          : 0;
        baseAnnual = roundToCents(pay * value);
        salaryFraction = safeDivide(pay, totalCompensation, 1);
        // As a share of this person's pay: re-applied yearly when salary is tracked per person.
        personPayShare = safeDivide(pay, personTotal, 1);
      } else if (method === "fixed_per_period") {
        value = cv;
        periodsPerYear = schedule.periodsPerYear;
        // Includes the bonus check's one extra deduction, when it carries one.
        baseAnnual = roundToCents(
          js
            ? annualContributionWithBonus(c, js, periodsPerYear)
            : cv * periodsPerYear,
        );
      } else {
        // fixed_monthly / fixed_annual: a bonus check carrying it takes one more period's share.
        value = cv;
        baseAnnual = roundToCents(
          annualContributionWithBonus(
            c,
            js ?? { salary: 0 },
            schedule.periodsPerYear,
          ),
        );
      }

      const contribOwner =
        resolveOwnerName(c.personId, ctx.personNameById) ?? undefined;
      const contribParentCat =
        c.parentCategory ?? byAccount(ctx.perfCategoryMap, c);
      const behavior =
        c.retirementBehavior ?? byAccount(ctx.perfRetirementBehaviorMap, c);
      const scaling = byAccount(ctx.perfContributionScalingMap, c);

      return {
        category: cat,
        name: c.subType ?? c.accountType,
        method,
        value,
        salaryFraction,
        ...(personPayShare !== undefined ? { personPayShare } : {}),
        periodsPerYear,
        baseAnnual,
        taxTreatment: (c.taxTreatment ??
          "pre_tax") as ContributionSpec["taxTreatment"],
        personId: c.personId,
        ...specEmployer(c.jobId, js, personTotal),
        ownerName: contribOwner,
        contributionAccountId: c.id,
        account: specAccountOf(c.performanceAccountId),
        targetAnnual: c.targetAnnual ? Number(c.targetAnnual) : null,
        allocationPriority: c.allocationPriority,
        parentCategory: contribParentCat,
        // A workplace plan takes money only from a paycheck, whatever its row's job says.
        ...(!isPaidThroughPayroll(c) &&
          !isEmployerPlanType(cat) && { outsidePayroll: true as const }),
        ownership: c.ownership,
        retirementBehavior: behavior as ContributionSpec["retirementBehavior"],
        contributionScaling: scaling as ContributionSpec["contributionScaling"],
        hsaCoverageType: c.hsaCoverageType ?? null,
        ...partYearFields(c, ctx.splitYear),
        ...configuredFields(c, method),
        employerShare: safeDivide(
          employerMatchById.get(c.id) ?? 0,
          employerMatchByCategory[cat],
          0,
        ),
        matchNeedsContribution:
          c.employerMatchType === "percent_of_contribution",
        ...(c.autoMaximize && {
          maximize: { weight: baseAnnual, part: maximizePart(c) },
        }),
      };
    })
    .filter((spec): spec is ContributionSpec => spec !== null);

  // Base year contributions
  const annuals = (summaries: typeof contribByCategory) =>
    Object.fromEntries(
      getAllCategories().map((cat) => [cat, summaries[cat].annual]),
    ) as Record<AccountCategory, number>;
  const baseYearContributions = annuals(contribByCategory);

  return {
    contributionSpecs,
    baseYearContributions,
    baseYearEmployerMatch: employerMatchByCategory,
    employerMatchRateByCategory,
    retirementOnly: {
      baseYearContributions: annuals(retirementOnly.contribByCategory),
      baseYearEmployerMatch: retirementOnly.employerMatchByCategory,
      employerMatchRateByCategory: matchRates(
        retirementOnly.employerMatchByCategory,
      ),
    },
    totalCompensation,
    incompleteAccountIds: Array.from(
      new Set([...aggregationIncompleteIds, ...specBuilderIncompleteIds]),
    ),
  };
}
