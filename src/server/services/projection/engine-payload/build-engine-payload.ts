/**
 * Retirement-scoped engine payload: turns `fetchRetirementData` (load.ts) into `baseEngineInput`
 * plus the computed values the retirement routers expose. Callers add their own
 * accumulation/decumulation overrides and decumulation defaults.
 *
 * It reads the profile (`planProfileOf`), then the people and their pay (`planPeopleAndPay`), then
 * what they put in (`planContributions`), and builds the engine's input from the three.
 */
import { storedInteger } from "@/lib/utils/stored-integer";
import { calendarYear } from "@/lib/utils/date";
import { loadExpenseEndings } from "./expense-endings";
import {
  loadGrowthModel,
  planGrowth,
} from "@/server/services/simulation/growth-model";
import {
  classifyAssetClasses,
  stockShareByAge,
} from "@/lib/pure/simulation/stock-share";
import { returnFilerSetting } from "@/lib/pure/tax/filing-status";
import { returnCoverage } from "@/lib/pure/tax/return-coverage";
import { projectionNotCovered } from "@/lib/config/plan-exclusions";
import { unlinkedSpecsNote } from "@/lib/pure/contributions/unlinked-specs";
import { isWorkingYear, openingParts } from "@/lib/pure/engine";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { profileFiRate } from "@/lib/pure/net-worth/net-worth";
import { sumBy, safeDivide } from "@/lib/utils/math";
import { buildSocialSecurityEntries } from "@/lib/pure/retirement/social-security-entries";
import { buildDistributionTaxRates } from "@/lib/pure/tax/distribution-tax-rates";
import { resolvePhaseExpenses, typedBudgets } from "./budget-expenses";
import { ageStepAt } from "./age-steps";
import { retirementContributions } from "@/lib/pure/contributions/retirement-contributions";
import { applyProfiles, contributionsOn, type RetirementData } from "./load";
import { earnerPaychecks } from "./paychecks";
import { budgetSummaries } from "./display";
import { startingAccounts } from "./accounts";
import { growthSettings } from "./growth-settings";
import { planContributions } from "./plan-contributions";
import { planPeopleAndPay } from "./people-and-pay";
import { type EnginePayloadOptions, planProfileOf } from "./plan-profile";
import { simpleModeParts, taxSplitsOf } from "./savings-defaults";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import type { Db } from "@/lib/db";
import { readsOf } from "@/server/data/request-scope";

/**
 * Build the shared engine payload from raw DB data: computed values plus a base engine input
 * without the per-caller accumulation/decumulation overrides and decumulation defaults.
 */
export async function buildEnginePayload(
  db: Db,
  loaded: RetirementData,
  opts: EnginePayloadOptions,
) {
  const data = contributionsOn(loaded, opts.asOf);
  const { people, perfAccounts, allAppSettings } = data;
  const reads = opts.reads ?? readsOf(db);

  const profile = planProfileOf(data, opts);
  if (!profile) return null;
  const {
    primaryPerson,
    activeProfileId,
    viewedProfile,
    settings,
    profileStatus,
    thisYearFiling,
    filingStatus,
    asOfDate,
    currentYear,
    workingYearReturn,
  } = profile;

  const applied = await applyProfiles(db, data, opts);
  const { profileOpts } = applied;
  const household = await planPeopleAndPay(db, data, profile, applied, {
    today: opts.asOf,
    retirementAgeDelta: opts.retirementAgeDelta,
    reads,
  });
  const {
    perPersonSettings,
    activeJobs,
    jobSalaries,
    totalCompensation,
    timeline,
    age,
    payInput,
  } = household;

  const settingsMap = new Map(
    allAppSettings.map((setting) => [setting.key, setting.value] as const),
  );
  const rises = growthSettings(settingsMap, settings);
  const contributions = await planContributions(
    db,
    data,
    profile,
    household,
    applied.allContribs,
    { irsLimitGrowthRate: rises.irsLimitGrowthRate, reads },
  );
  const { capped, contributionData, activeAgeSteps, profileSwitches } =
    contributions;
  const { contribByCategory } = capped;
  const { contributionSpecs } = contributionData;

  const growthModel = await loadGrowthModel(
    db,
    activeProfileId,
    household.planWithdrawalsStartAge,
    data,
  );
  const growth = planGrowth(
    growthModel,
    household.planDates,
    toNumber(settings.annualInflation),
  );
  const typed = typedBudgets(
    data.budgetOverrideRows,
    activeProfileId,
    currentYear,
  );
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
    allBudgetProfiles: data.allBudgetProfiles,
    allBudgetItems: data.allBudgetItems,
    globalActiveCol: storedInteger(settingsMap.get(SK_BUDGET_ACTIVE_COLUMN), 0),
    retirementProfile: viewedProfile,
    opts: profileOpts,
  });
  const expenseEndings = await loadExpenseEndings(db, {
    items: data.allBudgetItems,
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

  const {
    portfolioByTaxType,
    portfolioByTaxTypeByParentCat,
    portfolioByAccount,
    portfolioTotal,
    accountBreakdownByCategory,
    inputWarnings,
    accountNoteAt,
    addAccountNotes,
    individualAccounts,
  } = startingAccounts(data, {
    settings,
    perPersonSettings,
    asOfDate,
  });
  inputWarnings.push(
    ...contributions.notes,
    ...growthModel.unreadable,
    ...(settings.inflationHeld?.notes ?? []),
    ...household.years.notes,
    ...typed.notes,
    ...retirementBudget.notes,
    ...household.peopleNotes,
  );
  // The status the plan's first year files, QSS included (the plan files those years as Single):
  // the people's pay is today's.
  const { projection: notCovered } = returnCoverage(
    isWorkingYear(timeline, currentYear)
      ? thisYearFiling.status
      : (profileStatus ?? thisYearFiling.status),
    perPersonSettings.map((person) => ({
      birthYear: person.birthYear,
      isPrimary: person.isPrimary,
      hasPay: household.plannedSalaries.some(
        (salary) =>
          salary.job.personId === person.personId && salary.totalComp > 0,
      ),
    })),
    currentYear,
  );
  if (notCovered) inputWarnings.push(projectionNotCovered(notCovered));
  addAccountNotes(unlinkedSpecsNote(contributionSpecs, profileSwitches));

  const { simpleTaxMode } = simpleModeParts(
    portfolioByTaxTypeByParentCat,
    contributionData,
    capped.retirementContributionTotals,
  );

  const { resolvedTax, bracketData, irsLimitYears } = profile.taxYear;
  const distributionTaxRates = buildDistributionTaxRates({
    settings,
    filingStatus,
    limitsMap: resolvedTax.limits,
    bracketData,
    ltcgBracketData: profile.taxYear.ltcgBracketData,
    irmaaBracketData: profile.taxYear.irmaaBracketData,
    latestTaxYear: profile.taxYear.latestTaxYear,
    sectionYears: resolvedTax.sectionYears,
    earlierTaxYears: profile.taxYear.earlierTaxYears,
    taxParamsVersion: resolvedTax.version,
    accumulationExpenses,
    decumulationExpenses,
    annualExpensesVal: accumulationExpenses,
  });

  const returnFilerId = returnFilerSetting(allAppSettings);
  // Base engine input (without accumulationOverrides, decumulationOverrides, decumulationDefaults)
  const baseEngineInput = {
    ...payInput,
    // A switch row's salary goes after the plain rows, so it wins a year both set.
    perPersonSalaryOverrides: [
      ...payInput.perPersonSalaryOverrides,
      ...contributions.perPersonSalaryAdds,
    ],
    // Year 0's retirement rate is its age step's, a profile switch's rule.
    accumulationDefaults: {
      contributionRate: ageStepAt(activeAgeSteps, currentYear).contributionRate,
      taxSplits: taxSplitsOf(contribByCategory),
    },
    currentAge: age,
    projectionEndYear: timeline.projectionEndYear,
    paychecks: earnerPaychecks(household.paycheckData, jobSalaries),
    budgetContributionLines: accumulationContributionLines,
    // Each earner's own raise, or the primary person's for one with no settings (a dependent with a
    // job). Null (none typed): pay follows inflation, which the engine reads by year.
    salaryGrowthRateByPerson: Object.fromEntries(
      Object.keys(payInput.salaryByPerson).map((id) => [
        id,
        toNumberOrNull(
          (
            perPersonSettings.find((p) => p.personId === Number(id)) ??
            perPersonSettings.find((p) => p.personId === primaryPerson.id)
          )?.salaryAnnualIncrease,
        ),
      ]),
    ),
    salaryCap: settings.salaryCap ? toNumber(settings.salaryCap) : null,
    budgetOverrides: typed.dbBudgetOverrides,
    irsLimitCaps: {
      ...irsLimitYears,
      people: capped.irsLimitPeople,
      filingStatus: filingStatus ?? "", // as loadCapHousehold: unknown, married rules off
    },
    limitGrowthRate: rises.irsLimitGrowthRate,
    employerMatchRateByCategory: contributionData.employerMatchRateByCategory,
    contributionSpecs,
    baseYearContributions: contributionData.baseYearContributions,
    baseYearEmployerMatch: contributionData.baseYearEmployerMatch,
    profileSwitches: profileSwitches.length > 0 ? profileSwitches : undefined,
    brokerageContributionRamp: rises.brokerageContributionRamp,
    brokerageGoals: data.brokerageGoalRows.map((g) => ({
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
    // No start-age shift: the real plan.
    socialSecurityEntries: buildSocialSecurityEntries(
      perPersonSettings,
      filingStatus,
    ),
    birthYear: calendarYear(primaryPerson.dateOfBirth),
    // Always there when the plan runs: without one the payload is not configured.
    ...(filingStatus && { filingStatus }),
    ...(workingYearReturn && { workingYearReturn }),
    enableIrmaaAwareness: settings.enableIrmaaAwareness,
    irmaaOnTopOfBudget: settings.irmaaOnTopOfBudget,
    gapYearStopSaving: settings.gapYearStopSaving,
    primaryPersonId: primaryPerson.id,
    ...(returnFilerId !== null && { returnFilerPersonId: returnFilerId }),
    people: household.enginePeople,
    perPersonBirthYears: perPersonSettings.map((p) => p.birthYear),
    stockShareByAge:
      stockShareByAge(
        growthModel.mix,
        classifyAssetClasses(data.classBucketRows),
        age,
        household.planEndAge,
      ) ?? undefined,
  };

  const { budgetProfileSummaries } = await budgetSummaries(
    data.allBudgetProfiles,
    data.allBudgetItems,
    db,
    profileOpts,
  );
  return {
    baseEngineInput,
    /** The people, their jobs and pay, and the plan's ages. */
    household: {
      primaryPerson,
      people,
      /** The day the plan's jobs are read against. */
      today: opts.asOf,
      activeJobs,
      jobSalaries,
      totalCompensation,
      salaryByPerson: household.salaryByPerson,
      salaryOverrideRows: profile.salaryOverrideRows,
      perPersonSettings,
      householdPerson: household.householdPerson,
      age,
      planWithdrawalsStartAge: household.planWithdrawalsStartAge,
      planEndAge: household.planEndAge,
    },
    /** The Retirement Profile: its settings, growth and tax rates, and what each phase spends. */
    plan: {
      /** The profile's id: whose Changes by year the plan reads. */
      retirementProfileId: activeProfileId,
      settings,
      filingStatus,
      fiRate: profileFiRate(viewedProfile).rate,
      growthModel,
      relevantReturnRates: growth.rates,
      distributionTaxRates,
      rothConversionPresets: [0, ...bracketData.map((b) => b.rate)]
        .filter((v, i, a) => a.indexOf(v) === i)
        .sort((a, b) => a - b),
      noRetirementBudget,
      retirementBudget,
      accumulationExpenses,
      accumulationTyped,
      decumulationExpenses,
      accProfile,
      accCol,
      decProfile,
      decCol,
      budgetProfileSummaries,
      budgetOverrideRows: typed.budgetChanges,
    },
    /** Balances and contributions, by account and by category. */
    accounts: {
      portfolioByTaxType,
      portfolioByTaxTypeByParentCat,
      portfolioByAccount,
      portfolioTotal,
      accountBreakdownByCategory,
      /** Each performance account by id, for contribution display names. */
      perfAccountMap: new Map(
        perfAccounts.map((account) => [account.id, account]),
      ),
      activeContribs: capped.activeContribs,
      limits: capped.limitsMap,
      contribByCategory,
      employerMatchByCategory: capped.employerMatchByCategory,
      /** The household's own contributions add up to $0 and someone still works in the plan's
       *  first year, its work months in a retirement year included. With no Contribution
       *  Profile active, `activeProfileRunNotes` says why instead. */
      startsWithNoSaving:
        !!data.contributionProfileRow &&
        sumBy(Object.values(contribByCategory), (c) => c.annual) <= 0 &&
        (isWorkingYear(timeline, currentYear) ||
          Object.values(payInput.retirementYearWorkMonths ?? {}).some(
            (months) => months > 0,
          )),
      // Retirement contribution rate on total compensation (bonus included),
      // retirement contributions only: the engine's rate ceiling leaves Portfolio
      // savings alone, so the rate it caps against must not count them either.
      displayContribRate: safeDivide(
        retirementContributions(contributionSpecs),
        totalCompensation,
        0,
      ),
      activeAgeSteps,
      simpleTaxMode,
    },
    /** Why projections can't run: the profile's growth choice gives no rates, no Retirement
     *  budget says what to spend, or no filing status says how the household files. */
    notConfigured:
      growth.notConfigured ??
      (noRetirementBudget
        ? ("no_retirement_budget" as const)
        : filingStatus === null
          ? ("no_filing_status" as const)
          : null),
  };
}
