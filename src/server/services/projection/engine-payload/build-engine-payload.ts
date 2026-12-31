/**
 * Retirement-scoped engine payload: turns `fetchRetirementData` (load.ts) into `baseEngineInput`
 * plus the computed values the retirement routers expose. Callers add their own
 * accumulation/decumulation overrides and decumulation defaults.
 */
import { storedInteger } from "@/lib/utils/stored-integer";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { calendarYear, parseLocalDateOnly } from "@/lib/utils/date";
import { isEndedYearsLastDay } from "@/lib/pure/paycheck/year-read-on";
import { loadExpenseEndings } from "./expense-endings";
import {
  householdTimeline,
  planEndAge,
  planWithdrawalsStartAge,
  stopsWorkingYear,
  withLastDays,
} from "@/lib/pure/household/household-timeline";
import {
  loadGrowthModel,
  planGrowth,
} from "@/server/services/simulation/growth-model";
import {
  classifyAssetClasses,
  stockShareByAge,
} from "@/lib/pure/simulation/stock-share";
import {
  readProfileFilingStatus,
  retirementFilingStatus,
  returnFilerSetting,
  workingYearsFilingStatus,
} from "@/lib/pure/tax/filing-status";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";
import { returnCoverage } from "@/lib/pure/tax/return-coverage";
import { projectionNotCovered } from "@/lib/config/plan-exclusions";
import { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import { unlinkedSpecsNote } from "@/lib/pure/contributions/unlinked-specs";
import { contributionProfileNotes } from "@/server/services/contributions/active-field-notes";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import {
  isWorkingYear,
  openingParts,
  todaysPayByYear,
} from "@/lib/pure/engine";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { profileFiRate } from "@/lib/pure/net-worth/net-worth";
import {
  resolveRetirementProfileIdFrom,
  pickProfileSettingsRow,
} from "@/lib/pure/household/retirement-profile";
import type { AccountCategory } from "@/lib/config/account-types";
import { sumBy, safeDivide } from "@/lib/utils/math";
import { buildSocialSecurityEntries } from "@/lib/pure/retirement/social-security-entries";
import { buildDistributionTaxRates } from "@/lib/pure/tax/distribution-tax-rates";
import { resolvePhaseExpenses, typedBudgets } from "./budget-expenses";
import { buildProfileSwitches, loadSwitchProfiles } from "./profile-switches";
import { ageStepAt, profileYearSteps, rowPayOf } from "./age-steps";
import { retirementContributions } from "@/lib/pure/contributions/retirement-contributions";
import { applyProfiles, contributionsOn, type RetirementData } from "./load";
import { earnerPaychecks, payloadPaycheckData } from "./paychecks";
import { activeProfileRows, perPersonSettingsFor } from "./settings-for";
import { budgetSummaries } from "./display";
import {
  resolveTaxYear,
  workingYearReturnOf,
} from "@/lib/pure/tax/resolve-tax-year";
import { startingAccounts } from "./accounts";
import { capContributions } from "@/lib/pure/contributions/cap-contributions";
import { heldInYear } from "@/lib/pure/contributions/job-in-year";
import { isCountedRow } from "@/lib/pure/contributions/row-pay";
import { lastJobStepYear } from "@/lib/pure/contributions/year-job-shares";
import { plannedJobs, todaysJobs } from "@/lib/pure/household/profiles";
import { payloadJobYears } from "./job-years";
import { payByJob, planJobsOn, salariesByPerson } from "./pay";
import { growthSettings } from "./growth-settings";
import { simpleModeParts, taxSplitsOf } from "./savings-defaults";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import type { Db } from "@/lib/db";
import { type Reads, readsOf } from "@/server/data/request-scope";
import { loadKnownYear } from "@/server/services/contributions/known-year";
import type { WhatIfPayloadOptions } from "@/lib/pure/retirement/what-if";
import { readStoredInflation } from "@/lib/db/stored-inflation-rate";

/**
 * Build the shared engine payload from raw DB data: computed values plus a base engine input
 * without the per-caller accumulation/decumulation overrides and decumulation defaults.
 */
export async function buildEnginePayload(
  db: Db,
  loaded: RetirementData,
  opts: {
    asOf: Date;
    accumulationBudgetProfileId?: number;
    accumulationBudgetColumn?: number;
    accumulationExpenseOverride?: number;
    /** View a non-active retirement profile, like the profile ids `data` was read under. An id
     *  that names no profile is ignored (the active-profile resolution applies). */
    retirementProfileId?: number;
    reads?: Reads;
  } & WhatIfPayloadOptions,
) {
  const data = contributionsOn(loaded, opts.asOf);
  const {
    people,
    retSettings,
    retProfiles,
    retProfilePeople,
    allLimits,
    salaryOverrideRows,
    budgetOverrideRows,
    allBudgetProfiles,
    allBudgetItems,
    perfAccounts,
    allTaxBrackets,
    allLtcgBrackets,
    allIrmaaBrackets,
    allTaxParams,
    rateTables,
    brokerageGoalRows,
    allAppSettings,
    classBucketRows,
  } = data;

  const { salaryProfileActiveMap, allContribs, patchedJobs, profileOpts } =
    await applyProfiles(db, data, opts);

  const primaryPerson = getPrimaryPerson(people);
  if (!primaryPerson) return null;

  // Household assumptions come from the active profile's row, so profiles are swappable.
  const activeProfileId =
    opts.retirementProfileId != null &&
    retProfiles.some((p) => p.id === opts.retirementProfileId)
      ? opts.retirementProfileId
      : resolveRetirementProfileIdFrom(allAppSettings, retProfiles);
  // The primary person's row in the profile: each person's row has its own copy of the
  // household columns, and the copies can disagree.
  const settings = readStoredInflation(
    pickProfileSettingsRow(retSettings, activeProfileId, primaryPerson.id),
  );
  if (!settings) return null;
  // The household person's per-person row: the ages a person with none reads.
  const profileRows = activeProfileRows(
    retProfilePeople.filter((r) => r.profileId === activeProfileId),
    settings.personId,
  );
  if (!profileRows) return null;

  // This year's return, which working years file too, and retirement years' (the profile's, or
  // "Auto": this year's). Nothing known: null, and the payload is not configured
  // (`no_filing_status`).
  const profileStatus = readProfileFilingStatus(settings.filingStatus).value;
  const thisYearFiling = thisYearFilingStatus(allAppSettings, profileStatus);
  const filingStatus = retirementFilingStatus(
    profileStatus,
    thisYearFiling.status,
  );
  // The plan's "as of": a selected snapshot's calendar day (local), else opts.asOf.
  const asOfDate = data.snapshotData?.snapshot.snapshotDate
    ? parseLocalDateOnly(data.snapshotData.snapshot.snapshotDate)
    : opts.asOf;
  const currentYear = asOfDate.getFullYear();
  const reads = opts.reads ?? readsOf(db);
  // In January the latest snapshot can still be December 31's.
  const hasYearEnded = isEndedYearsLastDay(
    calendarDateOf(asOfDate),
    calendarDateOf(opts.asOf),
  );
  // What is known is today's: a plan on a picked, older snapshot reads its own on the checks paid.
  const known =
    data.readUnder.snapshotId === undefined
      ? await loadKnownYear(db, asOfDate, reads, hasYearEnded)
      : undefined;
  const taxYearOn = (status: typeof filingStatus) =>
    resolveTaxYear(
      status,
      retProfiles,
      activeProfileId,
      allTaxParams,
      allLimits,
      allTaxBrackets,
      allLtcgBrackets,
      allIrmaaBrackets,
      currentYear,
      rateTables,
    );
  const {
    resolvedTax,
    latestTaxYear,
    earlierTaxYears,
    irsLimitYears,
    ltcgBracketData,
    irmaaBracketData,
    bracketData,
  } = taxYearOn(filingStatus);
  const workingYearReturn = workingYearReturnOf(
    workingYearsFilingStatus(thisYearFiling.status),
    filingStatus,
    taxYearOn,
  );

  const heldJobs = plannedJobs(patchedJobs, opts.asOf);
  const {
    perPersonSettings: typedSettings,
    enginePeople,
    notes,
    householdPerson,
  } = perPersonSettingsFor(people, profileRows, {
    status: thisYearFiling.status,
    jobs: heldJobs,
    year: currentYear,
    retirementAgeDelta: opts.retirementAgeDelta,
  });
  const { budgetProfileSummaries } = await budgetSummaries(
    allBudgetProfiles,
    allBudgetItems,
    db,
    profileOpts,
  );

  // The jobs the plan pays, each between its own dates, read against today (the balances are the
  // snapshot's), and the ones that are each person's pay today.
  const planned = withLastDays(heldJobs, typedSettings);
  const perPersonSettings = typedSettings.map((person) => ({
    ...person,
    stopsWorkingYear: stopsWorkingYear(person, planned),
  }));
  const activeJobs = todaysJobs(planned, opts.asOf);
  // Every date in the plan, from each person's own age and dates.
  const timeline = householdTimeline({
    people: perPersonSettings,
    primaryPersonId: primaryPerson.id,
    jobs: planned,
    baseYear: currentYear,
  });
  const age = timeline.currentAge;
  const planDates = { ...timeline, asOfDate };
  const growthModel = await loadGrowthModel(
    db,
    activeProfileId,
    planWithdrawalsStartAge(planDates),
    data,
  );
  const growth = planGrowth(
    growthModel,
    planDates,
    toNumber(settings.annualInflation),
  );
  const paycheckData = await payloadPaycheckData(db, asOfDate, data, {
    reads,
    hasYearEnded,
  });
  const years = payloadJobYears(
    planned,
    patchedJobs,
    {
      retirementYear: timeline.retirementYear,
      asOf: asOfDate,
      today: opts.asOf,
    },
    salaryProfileActiveMap,
    { ...data, paycheckData },
  );
  const { jobSalaries, plannedSalaries, totalCompensation, endedThisYear } =
    payByJob(
      { activeJobs, planned, patchedJobs, today: opts.asOf },
      salaryProfileActiveMap,
      currentYear,
    );

  const {
    portfolioByTaxType,
    portfolioByTaxTypeByParentCat,
    portfolioByAccount,
    portfolioTotal,
    accountBreakdownByCategory,
    inputWarnings,
    accountNoteAt,
    addAccountNotes,
    personNameById,
    individualAccounts,
  } = startingAccounts(data, {
    settings,
    activeProfileId,
    opts,
    perPersonSettings,
    asOfDate,
  });
  const settingsMap = new Map(
    allAppSettings.map((s) => [s.key, s.value] as const),
  );
  const returnFilerId = returnFilerSetting(allAppSettings);
  const rises = growthSettings(settingsMap, settings);

  const {
    irsLimitPeople,
    capHousehold,
    activeContribs,
    contribByCategory,
    employerMatchByCategory,
    retirementContributionTotals,
  } = capContributions(
    irsLimitYears,
    rises.irsLimitGrowthRate,
    people,
    thisYearFiling,
    asOfDate,
    allContribs,
    activeJobs,
    { jobSalaries, endedThisYear },
    known,
  );

  const {
    salaryByPerson,
    hasMultiplePeople,
    soleEarnerId,
    profileSwitchOverrides,
    dbSalaryOverrides,
    perPersonSalaryOverrides,
  } = salariesByPerson(jobSalaries, primaryPerson, salaryOverrideRows);
  // What each plan year's pay is read from, here and in the engine.
  const payInput = {
    asOfDate,
    retirementYear: timeline.retirementYear,
    retirementYearByPerson: hasMultiplePeople
      ? timeline.retirementYearByPerson
      : undefined,
    ...years.splitMonths,
    jobs: planJobsOn(
      planned,
      salaryProfileActiveMap,
      currentYear,
      years.otherWages,
    ),
    currentSalary: totalCompensation,
    salaryByPerson: hasMultiplePeople ? salaryByPerson : undefined,
    salaryPersonId: hasMultiplePeople ? undefined : soleEarnerId,
    salaryOverrides: dbSalaryOverrides,
    perPersonSalaryOverrides: hasMultiplePeople
      ? perPersonSalaryOverrides
      : undefined,
  };

  const { switchProfileMap, switchSalaryProfileMap, switchWarnings } =
    await loadSwitchProfiles(db, profileSwitchOverrides, data.allJobs);
  const typed = typedBudgets(budgetOverrideRows, activeProfileId, currentYear);
  inputWarnings.push(...switchWarnings);
  inputWarnings.push(...contributionProfileNotes(data, switchProfileMap));

  inputWarnings.push(...growthModel.unreadable);
  inputWarnings.push(...(settings.inflationHeld?.notes ?? []));

  const viewedProfile = retProfiles.find((p) => p.id === settings.profileId);
  const globalColSetting = settingsMap.get(SK_BUDGET_ACTIVE_COLUMN);
  const {
    accProfile,
    accCol,
    decProfile,
    decCol,
    accumulationExpenses,
    accumulationTyped,
    accumulationContributionLines,
    decumulationExpenses,
    decumulationTyped,
    noRetirementBudget,
    retirementBudget,
  } = await resolvePhaseExpenses(db, {
    allBudgetProfiles,
    allBudgetItems,
    globalActiveCol: storedInteger(globalColSetting, 0),
    retirementProfile: viewedProfile,
    opts: profileOpts,
  });
  inputWarnings.push(...years.notes, ...typed.notes, ...retirementBudget.notes);
  inputWarnings.push(...notes);
  // The status the plan's first year files, QSS included (the plan files those years as Single):
  // the people's pay is today's.
  const { projection: notCovered } = returnCoverage(
    isWorkingYear(timeline, currentYear)
      ? thisYearFiling.status
      : (profileStatus ?? thisYearFiling.status),
    perPersonSettings.map((p) => ({
      birthYear: p.birthYear,
      isPrimary: p.isPrimary,
      hasPay: plannedSalaries.some(
        (s) => s.job.personId === p.personId && s.totalComp > 0,
      ),
    })),
    currentYear,
  );
  if (notCovered) inputWarnings.push(projectionNotCovered(notCovered));
  const expenseEndings = await loadExpenseEndings(db, {
    items: allBudgetItems,
    accumulation: {
      profile: accProfile,
      column: accCol,
      annual: accumulationExpenses,
      typed: accumulationTyped,
    },
    decumulation: {
      profile: decProfile,
      column: decCol,
      annual: decumulationExpenses,
      typed: decumulationTyped,
    },
    asOfDate,
  });

  // Build parentCategory lookup for contribution accounts (via linked performance account)
  const perfCategoryMap = new Map(
    perfAccounts.map((p) => [p.id, p.parentCategory]),
  );

  // Performance account lookup for contribution display names (keyed by id)
  const perfAccountMap = new Map(perfAccounts.map((p) => [p.id, p]));

  // Shared context for spec building (used by both the active profile and profile switches)
  const perfRetirementBehaviorMap = new Map(
    perfAccounts.map((p) => [p.id, p.retirementBehavior]),
  );
  const perfContributionScalingMap = new Map(
    perfAccounts.map((p) => [p.id, p.contributionScaling]),
  );
  const profileContribCtx = {
    perfCategoryMap,
    perfRetirementBehaviorMap,
    perfContributionScalingMap,
    personNameById,
    splitYear: years.splitYear,
    limits: capHousehold.limits,
  };

  // The row as the profile's contribution data reads it: its type narrowed, no label as null.
  const toContribDataRow = <C extends (typeof allContribs)[number]>(c: C) => ({
    ...c,
    accountType: c.accountType as AccountCategory,
    label: c.label ?? null,
  });
  const contributionData = buildProfileContribData(
    activeContribs.map(toContribDataRow),
    activeJobs,
    jobSalaries,
    profileContribCtx,
    rowPayOf(todaysPayByYear(payInput)(currentYear)),
  );
  const contributionSpecs = contributionData.contributionSpecs;

  const { profileSwitches, perPersonSalaryAdds, householdSalaryAdds } =
    buildProfileSwitches({
      profileSwitchOverrides,
      switchProfileMap,
      switchSalaryProfileMap,
      data,
      planned,
      payInput,
      salaryProfileActiveMap,
      perPersonSettings,
      inflationRate: toNumber(settings.annualInflation),
      hasMultiplePeople,
      profileContribCtx,
      capHousehold: {
        ...capHousehold,
        asOf: asOfDate,
        ended: { pay: [], rows: [], known },
      },
    });
  // The active profile on each year's jobs, capped at its ages, until the first switch: step 0 is
  // year 0; a later year that differs (a job's start or end, ages 50, 60–63, 64; a split year's
  // parts) switches.
  const firstContribSwitchYear = Math.min(
    ...profileSwitchOverrides
      .filter(
        (o) =>
          o.contributionProfileId &&
          switchProfileMap.has(o.contributionProfileId),
      )
      .map((o) => o.projectionYear),
  );
  const endedJobIds = new Set(endedThisYear.map((e) => e.job.id));
  const activeAgeSteps = profileYearSteps(
    allContribs
      .filter((c) => isCountedRow(c, planned, people))
      .map((c) => toContribDataRow(c)),
    { jobs: planned, pays: plannedSalaries },
    {
      ...capHousehold,
      asOf: asOfDate,
      split: years.splitYear,
      ended: {
        pay: endedThisYear,
        rows: allContribs.filter((c) => c.jobId && endedJobIds.has(c.jobId)),
        known,
      },
    },
    payInput,
    {
      from: currentYear,
      through: Math.min(
        firstContribSwitchYear - 1,
        lastJobStepYear(planned, timeline.retirementYear, currentYear),
      ),
    },
    profileContribCtx,
  );
  // Year 0 runs on `contributionSpecs`, today's jobs' rows, unless another job starts in it.
  const startsInYear0 = planned.some(
    (j) => !activeJobs.includes(j) && heldInYear(j, currentYear),
  );
  profileSwitches.push(
    ...(startsInYear0 && firstContribSwitchYear > currentYear
      ? activeAgeSteps
      : activeAgeSteps.slice(1)),
  );
  profileSwitches.sort((a, b) => a.year - b.year);
  addAccountNotes(unlinkedSpecsNote(contributionSpecs, profileSwitches));
  // A switch row's salary goes after the plain rows, so it wins a year both set.
  perPersonSalaryOverrides.push(...perPersonSalaryAdds);
  dbSalaryOverrides.push(...householdSalaryAdds);

  // Derive accumulation defaults from real paycheck/contribution data
  const totalRealContrib = sumBy(
    Object.values(contribByCategory),
    (c) => c.annual,
  );
  // Retirement contribution rate on total compensation (bonus included),
  // retirement contributions only: the engine's rate ceiling leaves Portfolio
  // savings alone, so the rate it caps against must not count them either.
  const displayContribRate = safeDivide(
    retirementContributions(contributionSpecs),
    totalCompensation,
    0,
  );

  const noContribData = totalRealContrib <= 0;

  // Year 0's retirement rate is its age step's, a profile switch's rule.
  const derivedAccumulationDefaults = {
    contributionRate: ageStepAt(activeAgeSteps, currentYear).contributionRate,
    taxSplits: taxSplitsOf(contribByCategory),
  };

  const { simpleTaxMode } = simpleModeParts(
    portfolioByTaxTypeByParentCat,
    contributionData,
    retirementContributionTotals,
  );

  const distributionTaxRates = buildDistributionTaxRates({
    settings,
    filingStatus,
    limitsMap: resolvedTax.limits,
    bracketData,
    ltcgBracketData,
    irmaaBracketData,
    latestTaxYear,
    sectionYears: resolvedTax.sectionYears,
    earlierTaxYears,
    taxParamsVersion: resolvedTax.version,
    accumulationExpenses,
    decumulationExpenses,
    annualExpensesVal: accumulationExpenses,
  });

  // No start-age shift: the real plan.
  const socialSecurity = buildSocialSecurityEntries(
    perPersonSettings,
    filingStatus,
  );

  // Base engine input (without accumulationOverrides, decumulationOverrides, decumulationDefaults)
  const baseEngineInput = {
    ...payInput,
    accumulationDefaults: derivedAccumulationDefaults,
    currentAge: age,
    projectionEndYear: timeline.projectionEndYear,
    paychecks: earnerPaychecks(paycheckData, jobSalaries),
    budgetContributionLines: accumulationContributionLines,
    // The sole earner's own rate, else the primary person's. Null (none typed): pay follows
    // inflation, which the engine reads by year.
    salaryGrowthRate: toNumberOrNull(
      (
        perPersonSettings.find((p) => p.personId === soleEarnerId) ??
        perPersonSettings.find((p) => p.personId === primaryPerson.id)
      )?.salaryAnnualIncrease,
    ),
    salaryGrowthRateByPerson: hasMultiplePeople
      ? Object.fromEntries(
          perPersonSettings.map((p) => [
            p.personId,
            toNumberOrNull(p.salaryAnnualIncrease),
          ]),
        )
      : undefined,
    salaryCap: settings.salaryCap ? toNumber(settings.salaryCap) : null,
    budgetOverrides: typed.dbBudgetOverrides,
    irsLimitCaps: {
      ...irsLimitYears,
      people: irsLimitPeople,
      filingStatus: filingStatus ?? "", // as loadCapHousehold: unknown, married rules off
    },
    limitGrowthRate: rises.irsLimitGrowthRate,
    employerMatchRateByCategory: contributionData.employerMatchRateByCategory,
    contributionSpecs,
    baseYearContributions: contributionData.baseYearContributions,
    baseYearEmployerMatch: contributionData.baseYearEmployerMatch,
    profileSwitches: profileSwitches.length > 0 ? profileSwitches : undefined,
    brokerageContributionRamp: rises.brokerageContributionRamp,
    brokerageGoals: brokerageGoalRows.map((g) => ({
      id: g.id,
      name: g.name,
      targetAmount: toNumber(g.targetAmount),
      targetYear: g.targetYear,
      priority: g.priority,
    })),
    individualAccounts: openingParts(individualAccounts, portfolioByAccount),
    ...(inputWarnings.length > 0 ? { inputWarnings, accountNoteAt } : {}),
    annualExpenses: accumulationExpenses,
    expenseEndings,
    // Always passed: retirement starts from the Retirement budget, and the
    // Coast FIRE need test has a need, even when it equals the working one.
    decumulationAnnualExpenses: decumulationExpenses,
    inflationRate: toNumber(settings.annualInflation),
    postRetirementRaise: settings.spendingRaise
      ? toNumber(settings.spendingRaise)
      : undefined,
    returnRates: growth.rates,
    // The primary person's, always in the plan; with 2+ people in it the engine reads
    // socialSecurityEntries instead.
    socialSecurityAnnual: socialSecurity.find(
      (e) => e.personId === primaryPerson.id,
    )!.annualAmount,
    ssStartAge: householdPerson.ssStartAge,
    // Two or more people, whoever earns: one person's SS goes through socialSecurityAnnual.
    socialSecurityEntries:
      perPersonSettings.length > 1 ? socialSecurity : undefined,
    birthYear: calendarYear(primaryPerson.dateOfBirth),
    // Always there when the plan runs: without one the payload is not configured.
    ...(filingStatus && { filingStatus }),
    ...(workingYearReturn && { workingYearReturn }),
    enableIrmaaAwareness: settings.enableIrmaaAwareness,
    irmaaOnTopOfBudget: settings.irmaaOnTopOfBudget,
    gapYearStopSaving: settings.gapYearStopSaving,
    primaryPersonId: primaryPerson.id,
    ...(returnFilerId !== null && { returnFilerPersonId: returnFilerId }),
    people: enginePeople,
    perPersonBirthYears: perPersonSettings.map((p) => p.birthYear),
    stockShareByAge:
      stockShareByAge(
        growthModel.mix,
        classifyAssetClasses(classBucketRows),
        age,
        planEndAge(planDates),
      ) ?? undefined,
  };

  return {
    primaryPerson,
    /** The active profile's later age steps (also in profileSwitches). */
    activeAgeSteps,
    settings,
    filingStatus,
    people,
    /** The day the plan's jobs are read against. */
    today: opts.asOf,
    activeJobs,
    activeContribs,
    jobSalaries,
    limits: capHousehold.limits,
    allContribs,
    age,
    // The plan's ages (the primary person's): rows carry these, so a page
    // finding the retirement year by age reads the same year the engine does.
    planWithdrawalsStartAge: planWithdrawalsStartAge(planDates),
    planEndAge: planEndAge(planDates),
    totalCompensation,
    portfolioByTaxType,
    portfolioByTaxTypeByParentCat,
    portfolioByAccount,
    portfolioTotal,
    accountBreakdownByCategory,
    personNameById,
    contribByCategory,
    employerMatchByCategory,
    employerMatchRateByCategory: contributionData.employerMatchRateByCategory,
    salaryByPerson,
    hasMultiplePeople,
    salaryOverrideRows,
    budgetOverrideRows: typed.budgetChanges,
    perPersonSettings,
    householdPerson,
    budgetProfileSummaries,
    bracketData,
    rothConversionPresets: [0, ...bracketData.map((b) => b.rate)]
      .filter((v, i, a) => a.indexOf(v) === i)
      .sort((a, b) => a - b),
    relevantReturnRates: growth.rates,
    /** Why projections can't run: the profile's growth choice gives no rates, no Retirement
     *  budget says what to spend, or no filing status says how the household files. */
    notConfigured:
      growth.notConfigured ??
      (noRetirementBudget
        ? ("no_retirement_budget" as const)
        : filingStatus === null
          ? ("no_filing_status" as const)
          : null),
    noRetirementBudget,
    growthModel,
    displayContribRate,
    noContribData,
    totalRealContrib,
    contributionSpecs,
    derivedAccumulationDefaults,
    simpleTaxMode,
    distributionTaxRates,
    accumulationExpenses,
    accumulationTyped,
    decumulationExpenses,
    accProfile,
    accCol,
    decProfile,
    decCol,
    retirementBudget,
    fiRate: profileFiRate(viewedProfile).rate,
    perfCategoryMap,
    perfRetirementBehaviorMap,
    perfAccountMap,
    dbSalaryOverrides,
    dbBudgetOverrides: typed.dbBudgetOverrides,
    baseEngineInput,
  };
}
