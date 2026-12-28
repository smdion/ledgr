/** The contribution summary's build; callers read it through shared-summary.ts. Its
 *  input: the profile pair and the What-If tab's contribution and salary edits. */
import { z } from "zod/v4";
import { summaryProfileIdFields } from "@/lib/pure/household/profile-selection.schema";
import {
  zSandboxSalaryEntries,
  zSandboxContribActiveFields,
  zSandboxContribAdditions,
} from "@/lib/pure/household/what-if.schema";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import {
  loadLiveContributions,
  liveYearToDate,
} from "@/server/services/investments/live-contributions";
import {
  contribRemainingFraction,
  monthsDoneYtd,
  checksPaidYtd,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import {
  yearlyAmountsLeft,
  yearPlansByAccount,
} from "@/lib/pure/contributions/yearly-amounts-left";
import { jobChecksLeft } from "@/lib/pure/paycheck/job-last-check";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import { accountDisplayName, shortAccountLabels } from "@/lib/utils/format";
import { applySandboxSalaryEntries } from "@/lib/pure/household/compensation";
import { loadEffectiveSalaryProfileNoted } from "@/server/services/profiles/salary-profile-notes";
import { loadAndApplyProfileNoted } from "@/server/services/contributions/active-field-notes";
import { applyContribActiveFields } from "@/server/services/contributions/profile";
import { buildSandboxContribRow } from "@/server/services/contributions/profile";
import { toNumber } from "@/lib/utils/numbers";
import { getPeriodsPerYear } from "@/lib/config/pay-periods";
import { getAllPeople, listJobs } from "@/server/data/people";
import { listTrackedAccounts } from "@/server/data/account-names";
import { roundToCents } from "@/lib/utils/math";
import type {
  AccountTypeSnapshot,
  PersonSnapshot,
} from "@/lib/pure/contributions/summary.types";
import { jointAccountRows } from "@/lib/pure/contributions/joint-accounts";
import {
  contributionAccountsFor,
  perContributionRows,
  personPay,
} from "@/lib/pure/contributions/person-snapshot";
import {
  accountTypeSnapshots,
  contributionTotals,
} from "@/lib/pure/contributions/account-type-snapshots";
import { DEFAULT_PAY_PERIODS_PER_YEAR } from "@/lib/constants";
import {
  isPriorYearContributionWindow,
  payCalendarDay,
} from "@/lib/utils/date";
import { ageInYearOf } from "@/lib/pure/household/age";
import { computeViewAwareTotals } from "@/lib/pure/contributions/view-metrics";
import { afterTaxPlans } from "@/lib/pure/contributions/after-tax-room";
import { endedPayByCard, payByView } from "@/lib/pure/contributions/view-pay";
import { filterActiveJobs, findActiveJob } from "@/lib/pure/household/profiles";
import { loadCapHousehold } from "@/server/services/contributions/caps";
import { returnSpouses } from "@/lib/config/filing-status";
import { loadYearIrsLimits } from "@/server/services/contributions/year-irs-limits";
import {
  incompleteRowNotes,
  loadPageContributionAccounts,
} from "@/server/services/contributions/unknown-type-notes";
import {
  capForRequestWithYearMoney,
  yearLeft,
} from "@/lib/pure/contributions/cap-request";
import { loadStoredStamp } from "@/lib/db/stored-setting";
import {
  addRowMoney,
  contributionGroup,
  newCategoryMap,
  newGroupEntry,
  taxSideOf,
} from "@/lib/pure/contributions/contribution-group";
import { addExtraPayday } from "@/lib/pure/contributions/extra-payday-money";
import { splitYtdActuals } from "@/lib/pure/contributions/ytd-actuals";
import { addEndedJobLines } from "@/lib/pure/contributions/ended-job-lines";
import {
  addMoney,
  hasMoney,
  NOTHING,
  nothingSoFar,
} from "@/lib/pure/contributions/account-money-shares";

const NO_PAY: ReturnType<typeof personPay> = {
  pay: { salary: 0, bonusGross: 0 },
  salary: 0,
};

export const zContributionSummaryInput = z
  .object({
    ...summaryProfileIdFields,
    /** The What-If fields, each sent with the paycheck summary's identical one, so the pay
     *  stub and the contribution cards agree. */
    sandboxSalaryEntries: zSandboxSalaryEntries,
    sandboxContribActiveFields: zSandboxContribActiveFields,
    sandboxContribAdditions: zSandboxContribAdditions,
  })
  .optional();

export async function computeContributionSummary(
  ctx: { db: Db; scope: RequestScope },
  input: z.output<typeof zContributionSummaryInput>,
) {
  const currentYear = ctx.scope.asOf.getFullYear();
  const inPriorYearWindow = isPriorYearContributionWindow(ctx.scope.asOf);
  const priorYear = currentYear - 1;

  const [
    people,
    allJobs,
    contributionAccounts,
    limitsRecord,
    priorYearLimitsRecord,
    perfAccounts,
    currentYearPerfActuals,
    perfStamp,
  ] = await Promise.all([
    ctx.scope.load(getAllPeople),
    ctx.scope.load(listJobs),
    loadPageContributionAccounts(ctx.db, ctx.scope),
    loadYearIrsLimits(ctx.scope, currentYear),
    inPriorYearWindow
      ? loadYearIrsLimits(ctx.scope, priorYear)
      : Promise.resolve({}),
    listTrackedAccounts(ctx.scope),
    ctx.db
      .select({
        performanceAccountId: schema.accountPerformance.performanceAccountId,
        totalContributions: schema.accountPerformance.totalContributions,
        employerContributions: schema.accountPerformance.employerContributions,
      })
      .from(schema.accountPerformance)
      .where(eq(schema.accountPerformance.year, currentYear)),
    loadStoredStamp(ctx.db, "performance_last_updated"),
  ]);
  const allContributions = contributionAccounts.known;
  const dataDay = perfStamp ? payCalendarDay(new Date(perfStamp)) : null;

  const perfActualMap = new Map<
    number,
    { contributions: number; employerMatch: number }
  >();
  // Portfolio permission: actuals are live through today (investments/live-contributions), no gap
  // fill. Without it, and for a `recordedOnly` account, they are the stored ones.
  const live = (
    ctx.scope.can("portfolio")
      ? await loadLiveContributions(ctx.db, ctx.scope.asOf, ctx.scope)
      : []
  ).filter((c) => !c.recordedOnly);
  const liveThroughToday = new Set<number>();
  // The day each live account's latest contribution arrived: a month paid into is done (monthsDoneYtd).
  const contributedThrough = new Map(
    live
      .filter((c) => c.latestContributionDay !== null)
      .map((c) => [c.performanceAccountId, c.latestContributionDay!]),
  );
  // total_contributions includes employer match — split into employee-only + match
  for (const row of currentYearPerfActuals) {
    const total = toNumber(row.totalContributions);
    const match = toNumber(row.employerContributions);
    const before = perfActualMap.get(row.performanceAccountId);
    const money = { contributions: total - match, employerMatch: match };
    perfActualMap.set(
      row.performanceAccountId,
      before ? addMoney(before, money)! : money,
    );
  }

  for (const c of live) {
    const ytd = liveYearToDate(c);
    if (!hasMoney(ytd)) continue;
    perfActualMap.set(c.performanceAccountId, ytd);
    liveThroughToday.add(c.performanceAccountId);
  }

  // Card names: the institution shows only where two names would collide.
  const perfLabelMap = shortAccountLabels(
    new Map(perfAccounts.map((p) => [p.id, accountDisplayName(p)])),
  );

  // Salaries: the What-If sandbox first, then the Salary Profile (no id: the active one).
  const effectiveSalaryMap = applySandboxSalaryEntries(
    input?.sandboxSalaryEntries,
    new Map(),
  );
  const { salaryMap: salaryProfileActiveMap, notes: salaryNotes } =
    await loadEffectiveSalaryProfileNoted(
      ctx.db,
      input?.salaryProfileId,
      allJobs,
      filterActiveJobs(allJobs, ctx.scope.asOf),
    );
  const profileResult = await loadAndApplyProfileNoted(
    ctx.db,
    input?.contributionProfileId,
    allContributions,
    allJobs,
    salaryProfileActiveMap,
  );
  const pageNotes = [...profileResult.notes, ...salaryNotes];
  // What-If edits apply last, through the profile's own merge function.
  const sandboxed = applyContribActiveFields(
    profileResult.contribs,
    input?.sandboxContribActiveFields ?? {},
    true,
  );
  for (const [i, addition] of (
    input?.sandboxContribAdditions ?? []
  ).entries()) {
    sandboxed.push(buildSandboxContribRow(addition, -(i + 1)));
  }
  const effectiveJobs = profileResult.jobs;

  const asOfDate = payCalendarDay(ctx.scope.asOf);
  pageNotes.push(
    ...(await incompleteRowNotes(ctx.db, sandboxed, effectiveJobs, asOfDate)),
  );
  // The IRS-limit cap pass: every figure below reads the capped value.
  const capHousehold = await loadCapHousehold(
    ctx.db,
    people,
    limitsRecord,
    asOfDate,
    currentYear,
    ctx.scope,
  );
  const pass = capForRequestWithYearMoney(
    sandboxed,
    capHousehold,
    effectiveJobs,
    salaryProfileActiveMap,
    effectiveSalaryMap,
  );
  // This tax year's money and pay, as the cap pass counts them.
  const { rows: effectiveContributions, jobPay } = pass;
  const yearMoney = pass.yearMoney();

  const { contributionActualMap, jobsOnCards } = splitYtdActuals(
    effectiveContributions,
    effectiveJobs,
    jobPay,
    asOfDate,
    perfActualMap,
  );

  const startsAt = nothingSoFar(contributionActualMap);
  const endedPay = endedPayByCard(jobPay, jobsOnCards);
  const activeJobs = filterActiveJobs(effectiveJobs, asOfDate); // the engine's job list
  // Stored actuals run to the last Performance update, live ones to today.
  const storedDay = dataDay?.getFullYear() === currentYear ? dataDay : asOfDate;
  const plans = yearPlansByAccount(
    effectiveContributions,
    activeJobs,
    yearMoney,
    (accountId) => (liveThroughToday.has(accountId) ? asOfDate : storedDay),
    contributedThrough,
  );
  const yearlyLeft = new Map(
    [...plans].flatMap(([accountId, yearPlans]) => [
      ...yearlyAmountsLeft(yearPlans, perfActualMap.get(accountId) ?? NOTHING),
    ]),
  );
  const results: PersonSnapshot[] = await Promise.all(
    people.map(async (person) => {
      const currentJob = findActiveJob(effectiveJobs, person.id, asOfDate);
      // No current job: no pay. No pay recorded: missing, not $0. Their own rows: isOnPersonCards.
      const payPeriod = currentJob?.payPeriod;
      const activeJob = currentJob && payPeriod ? currentJob : null;
      const payMissing = currentJob && !activeJob;
      const { pay, salary } = activeJob
        ? personPay(
            salaryProfileActiveMap,
            activeJob,
            effectiveSalaryMap,
            person,
            currentYear,
          )
        : NO_PAY;
      const periodsPerYear = payPeriod
        ? getPeriodsPerYear(payPeriod)
        : DEFAULT_PAY_PERIODS_PER_YEAR;
      const checks =
        activeJob && payPeriod
          ? jobChecksLeft(activeJob, payPeriod, asOfDate)
          : { paid: 0, total: 0 };
      const yearPay = jobPay.find((js) => js.job.id === activeJob?.id);
      const yearCompensation = roundToCents(yearPay ? yearPay.totalComp : 0);
      const age = ageInYearOf(person.dateOfBirth, currentYear);

      const {
        bonusDate,
        accounts,
        yearAccounts,
        rawContribs,
        result,
        resolveContributionLimit,
        resolveContributionPriorYearLimit,
      } = contributionAccountsFor({
        effectiveContributions,
        jobs: effectiveJobs,
        activeJob,
        person,
        pay,
        asOfDate,
        salary,
        periodsPerYear,
        limitsRecord,
        age,
        priorYearLimitsRecord,
      });

      const household = {
        ...capHousehold,
        ...pass, // the capped rows, and the people with the months their HSA covers
        personId: person.id,
        priorYear: { year: priorYear, limits: priorYearLimitsRecord, people },
        soFar: contributionActualMap,
      };
      const { perContribData } = perContributionRows(
        rawContribs,
        yearAccounts,
        resolveContributionLimit,
        inPriorYearWindow,
        priorYear,
        resolveContributionPriorYearLimit,
        household,
      );

      const { categoryMap } = newCategoryMap();
      for (let i = 0; i < accounts.length; i++) {
        const account = accounts[i]!;
        const rawContribution = rawContribs[i]!;
        const linkedPerfLabel = rawContribution.performanceAccountId
          ? perfLabelMap.get(rawContribution.performanceAccountId)
          : null;
        const group = contributionGroup(rawContribution, linkedPerfLabel);
        const entry =
          categoryMap.get(group.groupKey) ??
          newGroupEntry(group, rawContribution, startsAt);
        // This tax year's money (none from a bonus check the job doesn't pay). Year-End adds the
        // bonus check's only when the year's actuals don't hold it (paid after their date).
        const money = yearMoney.get(rawContribution.id)!;
        const bonusEmp = roundToCents(money.bonus);
        const bonusMatch = roundToCents(money.matchOnBonus);
        const yearEmp = roundToCents(money.employee - money.bonus);
        const yearMatch = roundToCents(money.match);
        entry.bonus += bonusEmp;
        entry.fullMatchShareOfPay =
          account.fullMatchShareOfPay ?? entry.fullMatchShareOfPay;
        entry.electedPercent =
          entry.electedPercent !== null &&
          rawContribution.contributionMethod === "percent_of_salary"
            ? entry.electedPercent +
              toNumber(String(rawContribution.contributionValue))
            : null;
        if (rawContribution.performanceAccountId != null)
          entry.performanceAccountIds.add(rawContribution.performanceAccountId);
        const contributionActual = contributionActualMap.get(
          rawContribution.id,
        );
        const withBonus = yearEmp + bonusEmp;
        let yearEnd = { contributions: withBonus, employerMatch: yearMatch };
        // Blended = actual YTD + stale-gap fill + the rest on the row's job, as the engine picks it.
        const left = {
          ...yearLeft(rawContribution, activeJobs, asOfDate, periodsPerYear),
          monthsElapsed: monthsDoneYtd(
            asOfDate,
            rawContribution.performanceAccountId != null
              ? contributedThrough.get(rawContribution.performanceAccountId)
              : null,
          ),
        };
        const remaining = contribRemainingFraction(
          rawContribution.contributionMethod,
          left,
        );
        if (contributionActual) {
          // Stale gap since the performance date: payroll-cadence methods only (monthly, annual: own schedule).
          let stalePeriods = 0;
          const isPayrollCadence =
            rawContribution.contributionMethod === "percent_of_salary" ||
            rawContribution.contributionMethod === "fixed_per_period";
          if (
            isPayrollCadence &&
            dataDay &&
            payPeriod &&
            activeJob?.anchorPayDate &&
            !(
              rawContribution.performanceAccountId != null &&
              liveThroughToday.has(rawContribution.performanceAccountId)
            )
          ) {
            // Checks paid since the data's day: none before a start this year.
            const paid = (at: typeof asOfDate) =>
              checksPaidYtd(
                at,
                payPeriod,
                activeJob.anchorPayDate,
                periodsPerYear,
                activeJob.startDate,
              );
            stalePeriods = Math.max(0, paid(asOfDate) - paid(dataDay));
          }
          if (stalePeriods > 0) entry.ytdDataStale = true;
          const regularMatch =
            account.employerMatch - account.employerMatchOnBonus;
          const toCome = stalePeriods / left.periods + remaining;
          const stillYearly = yearlyLeft.get(rawContribution.id) ?? NOTHING;
          const actualsThrough =
            rawContribution.performanceAccountId != null &&
            liveThroughToday.has(rawContribution.performanceAccountId)
              ? asOfDate
              : dataDay;
          const bonusInActuals =
            bonusDate !== null &&
            actualsThrough != null &&
            bonusDate <= actualsThrough;
          yearEnd = {
            contributions:
              contributionActual.contributions +
              account.annualContribution * toCome +
              stillYearly.contributions +
              (bonusInActuals ? 0 : bonusEmp),
            employerMatch:
              contributionActual.employerMatch +
              regularMatch * toCome +
              stillYearly.employerMatch +
              (bonusInActuals ? 0 : bonusMatch),
          };
        }
        addRowMoney(entry, rawContribution, contributionActual, yearEnd);
        addExtraPayday(entry, money, yearEnd);
        const pyAmount =
          rawContribution.priorYearContribYear === priorYear
            ? toNumber(rawContribution.priorYearContribAmount)
            : 0;
        entry.priorYearAmount += pyAmount;
        entry.priorYearContributions.push({
          id: rawContribution.id,
          amount: pyAmount,
        });
        entry.employee += yearEmp;
        entry.match += yearMatch;
        entry.matchAvailable += roundToCents(money.matchAvailable);
        // Bonus-check money lands on the same tax side as the account's.
        entry[taxSideOf(rawContribution.taxTreatment)] += withBonus;
        // The paycheck input's isPayrollDeducted resolution (buildContribAccounts),
        // independent of the tax treatment split above.
        if (isPaidThroughPayroll(rawContribution)) {
          entry.payrollDeducted += withBonus;
        } else {
          entry.nonPayroll += yearEmp;
        }
        if (rawContribution.ownership === "joint") entry.isJoint = true;
        categoryMap.set(group.groupKey, entry);
      }
      const endedJobs = jobPay.filter(
        (js) => js.ended && js.job.personId === person.id,
      );
      addEndedJobLines(
        categoryMap,
        effectiveContributions,
        new Set(endedJobs.map((js) => js.job.id)),
        contributionActualMap,
        perfLabelMap,
      );

      // Limits per raw DB category key (not the display label), at the cap's HSA coverage.
      const { accountTypes } = accountTypeSnapshots(
        rawContribs,
        resolveContributionLimit,
        categoryMap,
        yearPay ? yearPay.salary * (yearPay.share ?? 1) : 0, // the salary on this year's contribution periods
        inPriorYearWindow,
        resolveContributionPriorYearLimit,
        household,
      );

      // Totals group by the stored parentCategory, not config, so a sub-type (ESPP) keeps its own.
      const group = contributionTotals(accountTypes, categoryMap);

      const totalsViews = computeViewAwareTotals({
        projected: {
          retirementWithoutMatch: group.retirementWithoutMatch,
          retirementWithMatch: group.retirementWithMatch,
          portfolioWithoutMatch: group.portfolioWithoutMatch,
          portfolioWithMatch: group.portfolioWithMatch,
        },
        blended: {
          retirementWithoutMatch: group.blendedRetWithoutMatch,
          retirementWithMatch: group.blendedRetWithMatch,
          portfolioWithoutMatch: group.blendedPortWithoutMatch,
          portfolioWithMatch: group.blendedPortWithMatch,
        },
        ytdActuals: startsAt && {
          retirement: group.ytdActualRetirement,
          portfolio: group.ytdActualPortfolio,
          retirementMatch: group.ytdActualRetirementMatch,
          portfolioMatch: group.ytdActualPortfolioMatch,
        },
        pay: payByView(
          activeJob && payPeriod && yearPay
            ? { job: { ...activeJob, payPeriod }, pay: yearPay }
            : null,
          asOfDate,
          endedPay.ofPerson(person.id),
          startsAt !== null,
        ),
      });

      return {
        person,
        salary: payMissing ? null : salary,
        totalCompensation: payMissing ? null : yearCompensation,
        bonusGross: roundToCents(pay.bonusGross),
        periodsPerYear,
        checksThisYear: checks.total,
        checksLeft: checks.total - checks.paid,
        accountTypes,
        perContribData,
        totals: {
          views: totalsViews,
          ytdActualRetirement: group.ytdActualRetirement,
          ytdActualPortfolio: group.ytdActualPortfolio,
          ytdActualRetirementMatch: group.ytdActualRetirementMatch,
          ytdActualPortfolioMatch: group.ytdActualPortfolioMatch,
        },
        result: activeJob ? result : null,
      };
    }),
  );

  // Joint accounts — computed at household level, not attributed to any person
  const jointAccountTypes: AccountTypeSnapshot[] = [];
  jointAccountRows(
    effectiveContributions,
    effectiveJobs,
    perfLabelMap,
    asOfDate,
    contributionActualMap,
    yearlyLeft,
    contributedThrough,
    limitsRecord,
    jointAccountTypes,
    capHousehold,
  );

  const jointTotals = {
    totalWithoutMatch: roundToCents(
      jointAccountTypes.reduce((s, a) => s + a.employeeContrib, 0),
    ),
    totalWithMatch: roundToCents(
      jointAccountTypes.reduce((s, a) => s + a.totalContrib, 0),
    ),
  };

  return {
    people: results,
    limits: limitsRecord,
    /** Each workplace plan's after-tax money this year, and the room left for it. */
    afterTaxPlans: afterTaxPlans(
      pass,
      yearMoney,
      activeJobs,
      limitsRecord,
      currentYear,
    ),
    /** The cap pass's filing status and return spouses: whether an HSA limit is shared. */
    filingStatus: capHousehold.filingStatus,
    spouses: returnSpouses(capHousehold.filingStatus, capHousehold.people),
    jointAccountTypes,
    jointTotals,
    // The household rate counts it; no person's does, as none counts the joint cards' money.
    ...(endedPay.ofJointCards > 0 && { jointEndedPay: endedPay.ofJointCards }),
    unknownTypeNotes: [...contributionAccounts.notes, ...pageNotes],
    priorYearWindow: inPriorYearWindow
      ? { priorYear, deadline: `April 15, ${currentYear}` }
      : null,
  };
}
