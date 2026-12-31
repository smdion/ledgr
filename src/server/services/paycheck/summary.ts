/** The paycheck summary (paycheck.computeSummary), priced on a profile pair, tax year and What-If. */
import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { DEFAULT_BONUS_DESTINATION } from "@/lib/config/enum-values";
import { bonusCheckContribution } from "@/lib/pure/paycheck/bonus";
import {
  getRegularPeriodsPerMonth,
  getBudgetFrequencyNote,
} from "@/lib/pure/paycheck/budget-periods";
import { jointRows } from "@/lib/pure/contributions/row-amounts";
import { getIncompleteContribAccountIds } from "@/lib/pure/contributions/profile-fields";
import { toNumber } from "@/lib/utils/numbers";
import { householdIncomeByView } from "@/lib/pure/household/income-by-view";
import {
  findActiveJob,
  nextJob,
  otherCurrentJobs,
} from "@/lib/pure/household/profiles";
import {
  iraDeductionRows,
  projectedDeductionRows,
} from "@/server/services/paycheck/household-return";
import { householdTotals } from "@/server/services/paycheck/household-totals";
import {
  jobPaycheckSetup,
  loadPaycheckData,
} from "@/server/services/paycheck/paycheck-setup";
import {
  jobPayYear,
  otherJobYears,
} from "@/server/services/paycheck/ended-job-year";
import {
  checkPaychecks,
  personYear,
  yearEarnings,
} from "@/lib/pure/paycheck/person-paycheck";
import { findNextPayDate } from "@/lib/pure/paycheck/pay-periods-in-year";
import type { zPaycheckSummaryInput } from "@/server/services/paycheck/paycheck-setup";

export async function computePaycheckSummary(
  ctx: { db: Db; scope: RequestScope },
  input: z.output<typeof zPaycheckSummaryInput>,
) {
  const data = await loadPaycheckData(ctx, input);
  const {
    people,
    allJobs,
    contributionAccounts,
    allEarnings,
    allContributions,
    resolvedTax,
    taxYear,
    tableNotesOf,
    priced,
    limitsRecord,
    salaryProfileActiveMap,
    accountActiveFields,
    effectiveJobs,
    asOfDate,
    capHousehold,
    effectiveContributions,
  } = data;

  const results = await Promise.all(
    people.map(async (person) => {
      // Personal (jobless) contributions show with or without a job: before the early returns.
      const incompleteAccountIds = getIncompleteContribAccountIds(
        allContributions.filter(
          (c) =>
            c.personId === person.id &&
            (c.jobId === null || allJobs.some((j) => j.id === c.jobId)),
        ),
        accountActiveFields,
      );

      // No current job (or an incomplete one): the year's pay is its other jobs' (null: none).
      const othersOnly = (shownJobId?: number) => {
        const others = otherJobYears(data, person, shownJobId);
        return {
          ...personYear(others.jobs),
          bonusNotCounted: others.undatedBonusEmployers,
          unpricedNotes: others.unpricedNotes,
        };
      };
      const activeJob = findActiveJob(effectiveJobs, person.id, asOfDate);
      if (!activeJob) {
        // A job that hasn't started: no paycheck yet, and its pay isn't counted until it starts.
        const upcoming = nextJob(effectiveJobs, person.id, asOfDate);
        return {
          person,
          job: null,
          salary: 0,
          paycheck: null,
          upcomingJob: upcoming
            ? {
                employerName: upcoming.employerName,
                startDate: String(upcoming.startDate).slice(0, 10),
              }
            : null,
          ...othersOnly(),
          rawDeductions: [],
          rawContribs: [],
          incompleteAccountIds,
        };
      }
      const jobForClient = activeJob;

      const setup = jobPaycheckSetup(data, activeJob, person, {
        sandbox: true,
      });
      const shown = jobPayYear(data, activeJob, person, {
        sandbox: true,
        ended: false,
      });
      if (!setup || shown.unpriced !== null) {
        return {
          person,
          job: jobForClient,
          salary: salaryProfileActiveMap.get(activeJob.id)?.salary ?? null,
          paycheck: null,
          ...othersOnly(activeJob.id),
          rawDeductions: [],
          rawContribs: [],
          incompleteAccountIds,
        };
      }
      const {
        comp,
        salary,
        periodsPerYear,
        taxBracketInput,
        jobDeductions,
        jobContributions,
        personalContributions,
        bonusTerms,
        contributionInputs,
        paycheckInput,
      } = setup;
      const { paycheck, paystubPaycheck, fullFormulaBonusEstimate } =
        checkPaychecks(
          paycheckInput,
          jobContributions,
          personalContributions,
          salary,
          limitsRecord,
          person,
          data.pricedYear,
          bonusTerms,
          comp,
        );
      const others = otherJobYears(data, person, activeJob.id);
      const { periodsBeforeStart } = paycheck;
      const year = yearEarnings(
        activeJob,
        { ...shown, periodsBeforeStart },
        others,
      );

      const rawContribs = [...jobContributions, ...personalContributions];
      const budgetOverride = activeJob.budgetPeriodsPerMonth ?? null;

      return {
        person,
        job: jobForClient,
        salary,
        // Named one by one: spread, they'd hide these fields from the people's shared type.
        earnings: year.earnings,
        projectedEarnings: year.projectedEarnings,
        income: year.income,
        years: year.years,
        bonusNotCounted: year.bonusNotCounted,
        yearPayNote: year.yearPayNote,
        /** Bonus terms in effect (the active Salary Profile's, with the What-If's
         *  edits on top), as numbers, for clients that pre-fill from the resolved
         *  value rather than `job`'s profile-unaware fields. */
        resolvedBonusTerms: {
          bonusPercent: toNumber(bonusTerms.bonusPercent),
          bonusMultiplier:
            bonusTerms.bonusMultiplier === null
              ? 1
              : toNumber(bonusTerms.bonusMultiplier),
          monthsInBonusYear: bonusTerms.monthsInBonusYear ?? 12,
          bonusOverride: comp.bonusOverride,
        },
        /** The next check, with the year's checks (`yearSchedule`) on what the year puts in. */
        paycheck: {
          ...paycheck,
          yearSchedule: shown.yearSchedule,
          nextPayDate: findNextPayDate(
            data.readOn.nextCheckAfter,
            paycheckInput.payPeriod,
            paycheckInput.payCalendar,
          ),
        },
        /** The paycheck on the configured contributions, its own checks included, for the
         *  pay-stub check. */
        paystubPaycheck,
        fullFormulaBonusEstimate,
        unpricedNotes: others.unpricedNotes,
        rawDeductions: jobDeductions,
        /** This job's other-pay lines with their per-check amount from
         *  the Salary Profile entry (0 when it sets none). */
        earningRows: allEarnings
          .filter((e) => e.jobId === activeJob.id)
          .map((e) => ({
            ...e,
            amount:
              salaryProfileActiveMap.get(activeJob.id)?.otherEarnings?.[
                String(e.id)
              ] ?? 0,
          })),
        rawContribs,
        otherCurrentJobs: otherCurrentJobs(effectiveJobs, activeJob, asOfDate),
        /** The year's Social Security / Medicare rates, wage base and Additional
         *  Medicare threshold, from tax data: what "Check against your pay stub"
         *  works back from. */
        ficaRates: {
          socialSecurity: taxBracketInput.socialSecurityRate,
          medicare: taxBracketInput.medicareRate,
          socialSecurityWageBase: taxBracketInput.socialSecurityWageBase,
          medicareWithholdingThreshold:
            taxBracketInput.medicareAdditionalThreshold,
          additionalMedicare: taxBracketInput.medicareAdditionalRate,
        },
        /** Where this job's bonus goes (its Salary Profile entry;
         *  absent = the budget). */
        bonusDestination:
          salaryProfileActiveMap.get(activeJob.id)?.bonusDestination ??
          DEFAULT_BONUS_DESTINATION,
        /** The accounts the bonus check takes, and how much — the
         *  accounts set to be taken from bonus checks (fromBonus). */
        bonusCheckAccounts: contributionInputs.flatMap((a) => {
          const amount = bonusCheckContribution(
            a,
            paycheck.bonusEstimate.bonusGross,
          );
          return a.id !== undefined && amount > 0 ? [{ id: a.id, amount }] : [];
        }),
        budgetPerMonth: getRegularPeriodsPerMonth(
          periodsPerYear,
          budgetOverride,
        ),
        budgetNote: getBudgetFrequencyNote(
          activeJob.payPeriod!,
          budgetOverride,
        ),
        incompleteAccountIds,
      };
    }),
  );

  const jointContribs = jointRows(
    effectiveContributions,
    effectiveJobs,
    asOfDate,
  );
  const {
    householdIncome,
    householdFilingStatus,
    householdTax,
    projectedTax,
    returnNotCovered,
    thirdAdultLeftOut,
    rothIra,
    hsaBuffers,
  } = householdTotals(
    results,
    capHousehold,
    { year: iraDeductionRows(data), projected: projectedDeductionRows(data) },
    data.rateTableOf,
    limitsRecord,
    { pricedYear: data.pricedYear, asOfYear: data.asOfYear },
  );

  const incomes = results.flatMap((r) => r.income ?? []);
  return {
    people: results,
    /** Someone held a job in the year (a full year at today's rate: holds one), and there is no
     *  pay because no Salary Profile is active. */
    lacksSalaryProfile: data.lacksSalaryProfile,
    jointContribs,
    /** The whole year's, every job's: what the tax is on. */
    householdIncome,
    /** Pay and take-home in each of the header's views (null: no pay this year). */
    householdIncomeViews:
      incomes.length > 0 ? householdIncomeByView(incomes) : null,
    /** The tax really owed this year: on every job's pay and the money the year puts in. */
    householdTax,
    /** The Projected view's: the same tax on its pay and contributions. Null when no one has a
     *  job today. */
    projectedTax,
    /** Why there is no household tax when the household doesn't fit on one return; null: it does. */
    returnNotCovered,
    /** A third adult without pay is listed: the household tax leaves out their own return. */
    thirdAdultLeftOut,
    /** The tax-return filing status the household tax was figured for
     *  (null: none saved, and the active Retirement Profile is on Auto). */
    filingStatus: householdFilingStatus,
    /** Where it came from: the household setting (confirmed, or filled
     *  from a W-4 at the upgrade), or the active Retirement Profile. */
    filingStatusSource: householdFilingStatus
      ? capHousehold.filingStatusSource
      : null,
    /** The children the credit counts, by birth year; null: not entered. */
    childBirthYears: capHousehold.childBirthYears,
    rothIra,
    hsaBuffers,
    unknownTypeNotes: [
      ...contributionAccounts.notes,
      ...tableNotesOf(priced),
      // With no Salary Profile, each says only that its job has no salary there.
      ...(data.lacksSalaryProfile
        ? []
        : results.flatMap((r) => r.unpricedNotes)),
    ],
    // The tax year priced on, and the year chips' years and the year none picked prices on.
    taxYear,
    ...data.yearChips,
    taxParamsVersion: resolvedTax?.version ?? 0,
  };
}
