/** The contribution summary's build; callers read it through shared-summary.ts. Its
 *  input: the profile pair, the tax year and the What-If tab's contribution and salary edits. */
import { z } from "zod/v4";
import { summarySelectionFields } from "@/server/services/profile-selection";
import {
  zSandboxSalaryEntries,
  zSandboxContribActiveFields,
  zSandboxContribAdditions,
} from "@/lib/pure/household/what-if.schema";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { loadLiveContributions } from "@/server/services/investments/live-contributions";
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
import { roundToCents, sumBy } from "@/lib/utils/math";
import type {
  AccountTypeSnapshot,
  PersonSnapshot,
} from "@/lib/pure/contributions/summary.types";
import { calculateContributions } from "@/lib/pure/contributions/contribution-totals";
import { paidJobsToday } from "@/lib/pure/contributions/row-pay";
import { jointAccountRows } from "@/lib/pure/contributions/joint-accounts";
import {
  contributionAccountsFor,
  perContributionRows,
  personPay,
  roomPerCheck,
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
import { loadCapHousehold } from "@/server/services/contributions/cap-household";
import {
  loadKnownYear,
  moneyByAccount,
} from "@/server/services/contributions/known-year";
import { returnSpouses } from "@/lib/config/filing-status";
import { loadYearIrsLimits } from "@/server/services/contributions/year-irs-limits";
import {
  incompleteRowNotes,
  loadPageContributionAccounts,
} from "@/server/services/contributions/unknown-type-notes";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import {
  addRowMoney,
  contributionGroup,
  newCategoryMap,
  newGroupEntry,
  taxSideOf,
} from "@/lib/pure/contributions/contribution-group";
import { salaryThisYear } from "@/lib/pure/contributions/this-year-amounts";
import { fullYearJobs } from "@/lib/pure/paycheck/full-year-jobs";
import { yearReadOn } from "@/lib/pure/paycheck/year-read-on";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { splitYtdActuals } from "@/lib/pure/contributions/ytd-actuals";
import { addPastMoneyLines } from "@/lib/pure/contributions/ended-job-lines";
import { switchedOffRows } from "@/lib/pure/contributions/switched-off-rows";
import {
  addMoney,
  hasMoney,
  hasRecordedMoney,
  NOTHING,
} from "@/lib/pure/contributions/account-money-shares";

const NO_PAY: ReturnType<typeof personPay> = {
  pay: { salary: 0, bonusGross: 0 },
  salary: 0,
};

const periodsOf = (job: { payPeriod: string } | null | undefined): number =>
  job ? getPeriodsPerYear(job.payPeriod) : DEFAULT_PAY_PERIODS_PER_YEAR;

export const zContributionSummaryInput = z
  .object({
    ...summarySelectionFields,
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
  const today = payCalendarDay(ctx.scope.asOf);
  const thisYear = today.getFullYear();
  const pricedYear = input?.taxYearOverride ?? thisYear;
  // The day the year is read on: its jobs, checks and money in below.
  const readOn = yearReadOn(today, pricedYear);
  const asOfDate = readOn.day;
  const inPriorYearWindow =
    pricedYear === thisYear && isPriorYearContributionWindow(today);
  const priorYear = pricedYear - 1;
  // None is in for a year that hasn't begun, and a full year at today's rate counts none.
  const countsMoneyIn = !readOn.isAhead && !input?.isFullYear;

  const [
    people,
    allJobs,
    contributionAccounts,
    limitsRecord,
    priorYearLimitsRecord,
    perfAccounts,
    live,
  ] = await Promise.all([
    ctx.scope.load(getAllPeople),
    ctx.scope.load(listJobs),
    loadPageContributionAccounts(ctx.db, ctx.scope),
    loadYearIrsLimits(ctx.scope, pricedYear),
    inPriorYearWindow
      ? loadYearIrsLimits(ctx.scope, priorYear)
      : Promise.resolve({}),
    listTrackedAccounts(ctx.scope),
    countsMoneyIn
      ? loadLiveContributions(ctx.db, asOfDate, ctx.scope, readOn.hasEnded)
      : null,
  ]);
  const allContributions = contributionAccounts.known;
  // Each tracked account with money in this year.
  const known = live && {
    accounts: moneyByAccount(live),
    unlinked: live.unlinked,
    contributedThrough: live.contributedThrough,
  };

  // Card names: the institution shows only where two names would collide.
  const perfLabelMap = shortAccountLabels(
    new Map(perfAccounts.map((p) => [p.id, accountDisplayName(p)])),
  );

  // Salaries: the What-If sandbox first, then the Salary Profile (no id: the active one).
  const effectiveSalaryMap = applySandboxSalaryEntries(
    input?.sandboxSalaryEntries,
    new Map(),
  );
  const {
    salaryMap: salaryProfileActiveMap,
    notes: salaryNotes,
    lacksProfile,
  } = await loadEffectiveSalaryProfileNoted(
    ctx.db,
    input?.salaryProfileId,
    allJobs,
    filterActiveJobs(allJobs, asOfDate),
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
  const effectiveJobs = input?.isFullYear
    ? fullYearJobs(profileResult.jobs, asOfDate)
    : profileResult.jobs;

  pageNotes.push(
    ...(await incompleteRowNotes(
      ctx.db,
      sandboxed,
      effectiveJobs,
      asOfDate,
      lacksProfile,
    )),
  );
  // The IRS-limit cap pass: every figure below reads the capped value.
  const capHousehold = await loadCapHousehold(
    ctx.db,
    people,
    limitsRecord,
    asOfDate,
    pricedYear,
    ctx.scope,
  );
  const pass = capForRequestWithYearMoney(
    sandboxed,
    capHousehold,
    effectiveJobs,
    salaryProfileActiveMap,
    effectiveSalaryMap,
    countsMoneyIn
      ? await loadKnownYear(ctx.db, asOfDate, ctx.scope, readOn.hasEnded)
      : undefined,
  );
  // This tax year's money and pay, as the cap pass counts them.
  const { rows: effectiveContributions, jobPay } = pass;
  const yearMoney = pass.yearMoney();
  const projectedMoney = pass.projected().yearMoney();

  const switchedOff = switchedOffRows(
    contributionAccounts.everyRow,
    new Set(
      [...effectiveContributions, ...contributionAccounts.leftOut].map(
        (r) => r.id,
      ),
    ),
    allJobs,
    pricedYear,
  );
  const { soFar, jobsOnCards } = splitYtdActuals(
    effectiveContributions,
    switchedOff,
    effectiveJobs,
    jobPay,
    asOfDate,
    known,
  );

  const endedPay = endedPayByCard(jobPay, jobsOnCards);
  const activeJobs = filterActiveJobs(effectiveJobs, asOfDate); // the engine's job list
  // What today's plan still brings each account with money in: its Year-End starts from that money.
  const plans = [
    ...yearPlansByAccount(
      effectiveContributions,
      activeJobs,
      pass.planMoney(),
      asOfDate,
      known?.contributedThrough,
    ),
  ].flatMap(([accountId, yearPlans]) => {
    const account = known?.accounts.get(accountId);
    return account && hasMoney(account.money) ? [{ yearPlans, account }] : [];
  });
  const remainingByRow = new Map(
    plans.flatMap((p) => p.yearPlans.map((y) => [y.contribId, y.remaining])),
  );
  const yearlyLeft = new Map(
    plans.flatMap(({ yearPlans, account }) => [
      ...yearlyAmountsLeft(yearPlans, account.money, {
        hasEnded: readOn.hasEnded,
        isRecorded: hasRecordedMoney(account),
      }),
    ]),
  );
  const results: PersonSnapshot[] = await Promise.all(
    people.map(async (person) => {
      // Every job held today counts. No current job: no pay. No pay recorded: missing, not $0.
      const paidJobs = paidJobsToday(effectiveJobs, person.id, asOfDate);
      const [shownJob] = paidJobs;
      const payMissing =
        !shownJob &&
        findActiveJob(effectiveJobs, person.id, asOfDate) !== undefined;
      // A per-paycheck figure is per paycheck of the job Paycheck shows.
      const checks = shownJob
        ? jobChecksLeft(shownJob, shownJob.payPeriod, asOfDate)
        : { paid: 0, total: 0 };
      const yearPays = paidJobs.flatMap((job) => {
        const pay = jobPay.find((js) => js.job.id === job.id);
        return pay ? [{ job, pay }] : [];
      });
      const age = ageInYearOf(person.dateOfBirth, pricedYear);

      const jobPlans = (shownJob ? paidJobs : [null]).map((job) => {
        const { pay, salary } = job
          ? personPay(
              salaryProfileActiveMap,
              job,
              // The What-If's pay is the shown job's alone (whatIfForJob).
              job === shownJob ? effectiveSalaryMap : new Map(),
              person,
              pricedYear,
            )
          : NO_PAY;
        const plan = contributionAccountsFor({
          effectiveContributions,
          jobs: effectiveJobs,
          activeJob: job,
          person,
          pay,
          asOfDate,
          salary,
          periodsPerYear: periodsOf(job),
          limitsRecord,
          age,
          priorYearLimitsRecord,
        });
        return { job, pay, salary, ...plan };
      });
      const { resolveContributionLimit, resolveContributionPriorYearLimit } =
        jobPlans[0]!;
      const rawContribs = jobPlans.flatMap((plan) => plan.rawContribs);
      const yearAccounts = jobPlans.flatMap((plan) => plan.yearAccounts);
      const plannedRows = jobPlans.flatMap(
        ({ job, bonusDate, accounts, rawContribs: rows }) =>
          rows.map((row, i) => ({
            rawContribution: row,
            account: accounts[i]!,
            job,
            bonusDate,
          })),
      );

      const household = {
        ...capHousehold,
        ...pass, // the capped rows, and the people with the months their HSA covers
        personId: person.id,
        priorYear: { year: priorYear, limits: priorYearLimitsRecord, people },
        soFar,
      };
      const { perContribData } = perContributionRows(
        rawContribs,
        // A limited row's year is the one its limit counts: the money in, and what is to come.
        yearAccounts.map((account, i) => {
          const row = rawContribs[i]!;
          if (!row.cap) return account;
          const { employee, match } = yearMoney.get(row.id)!;
          return {
            ...account,
            annualContribution: employee,
            employerMatch: match,
          };
        }),
        resolveContributionLimit,
        inPriorYearWindow,
        priorYear,
        resolveContributionPriorYearLimit,
        household,
      );

      const { categoryMap } = newCategoryMap();
      const matchByRow = new Map<number, Record<ViewMode, number>>();
      let shownJobPayroll = 0;
      for (const { rawContribution, account, job, bonusDate } of plannedRows) {
        const linkedPerfLabel = rawContribution.performanceAccountId
          ? perfLabelMap.get(rawContribution.performanceAccountId)
          : null;
        const group = contributionGroup(rawContribution, linkedPerfLabel);
        const entry =
          categoryMap.get(group.groupKey) ??
          newGroupEntry(group, rawContribution);
        // This tax year's money (none from a bonus check the job doesn't pay). Year-End adds the
        // bonus check's only when the year's actuals don't hold it (paid after their date).
        const money = yearMoney.get(rawContribution.id)!;
        const bonusEmp = roundToCents(money.bonus);
        const bonusMatch = roundToCents(money.matchOnBonus);
        const yearEmp = roundToCents(money.employee - money.bonus);
        const yearMatch = roundToCents(money.match);
        // Projected: today's plan all year. The limit counts the money in instead (limitMoney).
        const projected = projectedMoney.get(rawContribution.id)!;
        const projectedBonus = roundToCents(projected.bonus);
        const projectedRegular = roundToCents(
          projected.employee - projected.bonus,
        );
        const projectedOwn = projectedRegular + projectedBonus;
        entry.bonus += projectedBonus;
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
        if (job) entry.jobIds.add(job.id);
        const rowSoFar = soFar.get(rawContribution.id)!;
        const withBonus = yearEmp + bonusEmp;
        let yearEnd = { contributions: withBonus, employerMatch: yearMatch };
        const toCome = remainingByRow.get(rawContribution.id);
        if (toCome !== undefined) {
          // Money so far, and the plan from tomorrow to Dec 31. While no tracked account has any
          // of its money, the whole year's plan.
          const regularMatch =
            account.employerMatch - account.employerMatchOnBonus;
          const stillYearly = yearlyLeft.get(rawContribution.id) ?? NOTHING;
          const isBonusIn = bonusDate !== null && bonusDate <= asOfDate;
          yearEnd = {
            contributions:
              rowSoFar.contributions +
              account.annualContribution * toCome.contributions +
              stillYearly.contributions +
              (isBonusIn ? 0 : bonusEmp),
            employerMatch:
              rowSoFar.employerMatch +
              regularMatch * toCome.employerMatch +
              stillYearly.employerMatch +
              (isBonusIn ? 0 : bonusMatch),
          };
        }
        addRowMoney(entry, rawContribution, rowSoFar, yearEnd);
        matchByRow.set(rawContribution.id, {
          projected: roundToCents(projected.match),
          blended: roundToCents(yearEnd.employerMatch),
          ytd: roundToCents(rowSoFar.employerMatch),
        });
        const pyAmount =
          rawContribution.priorYearContribYear === priorYear
            ? toNumber(rawContribution.priorYearContribAmount)
            : 0;
        entry.priorYearAmount += pyAmount;
        entry.priorYearContributions.push({
          id: rawContribution.id,
          amount: pyAmount,
        });
        entry.limitMoney = addMoney(entry.limitMoney, {
          contributions: withBonus,
          employerMatch: yearMatch,
        });
        entry.employee += projectedRegular;
        entry.match += roundToCents(projected.match);
        entry.matchAvailable += roundToCents(projected.matchAvailable);
        // Bonus-check money lands on the same tax side as the account's.
        entry[taxSideOf(rawContribution.taxTreatment)] += projectedOwn;
        // The paycheck input's isPayrollDeducted resolution (buildContribAccounts),
        // independent of the tax treatment split above.
        if (isPaidThroughPayroll(rawContribution)) {
          entry.payrollDeducted += projectedOwn;
          if (job === shownJob) shownJobPayroll += projectedRegular;
        } else {
          entry.nonPayroll += projectedRegular;
        }
        if (rawContribution.ownership === "joint") entry.isJoint = true;
        categoryMap.set(group.groupKey, entry);
      }
      const endedJobs = new Set(
        jobPay
          .filter((js) => js.ended && js.job.personId === person.id)
          .map((js) => js.job.id),
      );
      addPastMoneyLines(
        categoryMap,
        [
          ...effectiveContributions.filter(
            (r) => r.jobId !== null && endedJobs.has(r.jobId),
          ),
          ...switchedOff.filter((r) => r.paidBy === person.id),
        ],
        endedJobs,
        soFar,
        perfLabelMap,
      );

      // Limits per raw DB category key (not the display label), at the cap's HSA coverage.
      const { accountTypes } = accountTypeSnapshots(
        rawContribs,
        resolveContributionLimit,
        categoryMap,
        new Map(yearPays.map(({ job, pay }) => [job.id, salaryThisYear(pay)])),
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
        ytdActuals: {
          retirement: group.ytdActualRetirement,
          portfolio: group.ytdActualPortfolio,
          retirementMatch: group.ytdActualRetirementMatch,
          portfolioMatch: group.ytdActualPortfolioMatch,
        },
        pay: payByView(
          yearPays,
          readOn.isAhead ? null : asOfDate,
          endedPay.ofPerson(person.id),
        ),
      });

      return {
        person,
        salary: payMissing ? null : sumBy(jobPlans, (plan) => plan.salary),
        totalCompensation: payMissing
          ? null
          : roundToCents(sumBy(yearPays, ({ pay }) => pay.totalComp)),
        bonusGross: roundToCents(
          sumBy(jobPlans, (plan) => plan.pay.bonusGross),
        ),
        checksThisYear: checks.total,
        checksLeft: checks.total - (readOn.isAhead ? 0 : checks.paid),
        checkRoom: roomPerCheck(
          { salary: jobPlans[0]!.salary, payrollMoney: shownJobPayroll },
          periodsOf(shownJob),
        ),
        accountTypes,
        perContribData: perContribData.map((row) => ({
          ...row,
          employerMatch: matchByRow.get(row.contribId)!,
        })),
        totals: {
          views: totalsViews,
          ytdActualRetirement: group.ytdActualRetirement,
          ytdActualPortfolio: group.ytdActualPortfolio,
          ytdActualRetirementMatch: group.ytdActualRetirementMatch,
          ytdActualPortfolioMatch: group.ytdActualPortfolioMatch,
        },
        result: shownJob
          ? calculateContributions({
              contributionAccounts: yearAccounts,
              limits: limitsRecord,
              asOfDate,
            })
          : null,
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
    soFar,
    yearlyLeft,
    remainingByRow,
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
      pricedYear,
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
      ? { priorYear, deadline: `April 15, ${pricedYear}` }
      : null,
  };
}
