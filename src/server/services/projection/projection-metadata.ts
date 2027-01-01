/** The parts of a projection response that need no engine run: what the
 *  Retirement, tax and brokerage pages read beside the result. */
import { calendarYear } from "@/lib/utils/date";
import { planYearSaving } from "@/lib/pure/engine";
import { planStartOf } from "@/lib/pure/household/household-timeline";
import { jobYearsNote } from "@/lib/pure/household/profiles";
import {
  accumulationAverageRate,
  rateStretches,
  returnRateAtAge,
} from "@/lib/pure/simulation/return-rate-breakpoints";
import { toNumber } from "@/lib/utils/numbers";
import {
  getAllCategories,
  categoriesWithTaxPreference,
} from "@/lib/config/account-types";
import { roundToCents } from "@/lib/utils/math";
import {
  strategyParamFields,
  type StrategyParamColumn,
} from "@/lib/config/withdrawal-strategies";
import {
  storedWithdrawalOrderSchema,
  storedWithdrawalSplitsSchema,
} from "@/lib/pure/engine/types";
import type { prepareProjectionRun } from "@/server/services/projection/projection-run";
import { projectionContributions } from "@/server/services/projection/projection-contributions";
import { planHealthOf } from "@/server/services/projection/plan-health";

type Run = Awaited<ReturnType<typeof prepareProjectionRun>>;
/** A built payload (not null), notConfigured or ready. */
type Payload = NonNullable<Run["payload"]>;

/** A settings row's strategy param columns, as stored. */
function pickStrategyParamColumns<
  T extends Partial<Record<StrategyParamColumn, unknown>>,
>(row: T): Pick<T, StrategyParamColumn> {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the keys are exactly the param columns
  return Object.fromEntries(
    strategyParamFields().map((f) => [f.column, row[f.column]]),
  ) as Pick<T, StrategyParamColumn>;
}

/** The plan's settings as the Profile settings band reads and writes them. */
export function projectionSettings({
  baseEngineInput,
  household,
  plan,
}: Payload) {
  const { planWithdrawalsStartAge, planEndAge, householdPerson } = household;
  const { settings, filingStatus, distributionTaxRates } = plan;
  return {
    // The plan's ages, on the same scale as each row's age. Not anyone's
    // setting: the household person's are ownRetirementAge / ownEndAge.
    retirementAge: planWithdrawalsStartAge,
    endAge: planEndAge,
    retirementYear: baseEngineInput.withdrawalsStartYear,
    ownRetirementAge: householdPerson.retirementAge,
    ownEndAge: householdPerson.endAge,
    annualInflation: settings.annualInflation,
    // With the rate, all a view's Today's $ needs (`runDeflator`).
    planStart: planStartOf(baseEngineInput.asOfDate),
    spendingRaise: settings.spendingRaise,
    // The household person's raise rate, as typed: null follows inflation.
    salaryAnnualIncrease:
      householdPerson.salaryAnnualIncrease == null
        ? null
        : String(householdPerson.salaryAnnualIncrease),
    // app_settings["brokerage_contribution_increase"] from the server-resolved
    // payload, so the assumptions report can state it.
    brokerageContributionIncrease: baseEngineInput.brokerageContributionRamp,
    // The household person: the primary one.
    personId: household.primaryPerson.id,
    // Client writes scope back to the profile these values came from, not the
    // globally-active one (see retirementSettings.upsert).
    profileId: settings.profileId,
    salaryCap: settings.salaryCap,
    // The viewed profile's FI rate (the FI target's), as a number.
    fiRate: plan.fiRate,
    taxMultiplier: settings.taxMultiplier,
    rothBracketTarget: settings.rothBracketTarget,
    enableRothConversions: settings.enableRothConversions,
    rothConversionTarget: settings.rothConversionTarget,
    withdrawalStrategy: settings.withdrawalStrategy,
    withdrawalRoutingMode: settings.withdrawalRoutingMode,
    /** Whether each is saved: null below with one saved is one that can't be read. */
    savedRouting: {
      order: settings.withdrawalOrder !== null,
      splits: settings.withdrawalSplits !== null,
    },
    withdrawalOrder:
      storedWithdrawalOrderSchema.safeParse(settings.withdrawalOrder).data ??
      null,
    withdrawalSplits:
      storedWithdrawalSplitsSchema.safeParse(settings.withdrawalSplits).data ??
      null,
    ...pickStrategyParamColumns(settings),
    rmdExcessHandling: settings.rmdExcessHandling,
    rmdExcessTargetPerformanceAccountId:
      settings.rmdExcessTargetPerformanceAccountId,
    socialSecurityPia: householdPerson.socialSecurityPia,
    ssStartAge: householdPerson.ssStartAge,
    enableIrmaaAwareness: settings.enableIrmaaAwareness,
    irmaaOnTopOfBudget: settings.irmaaOnTopOfBudget,
    gapYearStopSaving: settings.gapYearStopSaving,
    filingStatus,
    filingStatusExplicit: settings.filingStatus ?? null,
    standardDeduction: distributionTaxRates.standardDeduction ?? null,
  };
}

/** The return-rate schedule by age, and its rates at and around retirement. */
export function returnRateSummary(
  relevantReturnRates: Payload["plan"]["relevantReturnRates"],
  {
    age: currentAge,
    planWithdrawalsStartAge,
    planEndAge,
  }: Pick<
    Payload["household"],
    "age" | "planWithdrawalsStartAge" | "planEndAge"
  >,
) {
  const schedule = relevantReturnRates.map((r) => {
    const ageMatch = r.label.match(/(\d+)/);
    return { age: ageMatch ? Number(ageMatch[1]) : 0, rate: r.rate };
  });
  // The rate the engine uses at an age: the last row at or before it.
  const rows = schedule.map((r) => [r.age, r.rate] as const);
  return {
    currentAge,
    currentRate: schedule[0]?.rate ?? null,
    retirementRate: returnRateAtAge(rows, planWithdrawalsStartAge),
    /** From the year after withdrawals start, or today's once that is past, to the plan's end:
     *  empty with no rate. */
    postRetirementRates: rateStretches(
      rows,
      Math.max(currentAge, planWithdrawalsStartAge + 1),
      planEndAge,
    ),
    /** Null with no rate before retirement: missing, never a made-up rate. */
    avgAccumulation: accumulationAverageRate(
      relevantReturnRates,
      currentAge,
      planWithdrawalsStartAge,
    ),
    schedule,
  };
}

/** Everything in a projection response but the engine result, from a
 *  built run (ready or notConfigured). */
export function projectionMetadata(data: Run["data"], payload: Payload) {
  const { baseEngineInput, household, plan, accounts } = payload;
  const { people, today } = household;
  const { contribByCategory } = accounts;
  // portfolioAccountLabel wants id → name, for the contributionSpecs
  // perf-account-label fallback below.
  const nameMap = new Map(people.map((p) => [p.id, p.name] as const));

  return {
    /** Jobs that start later or end: each pays in the months between its dates. */
    jobYearsNote: jobYearsNote(
      baseEngineInput.jobs,
      today,
      (id) => nameMap.get(id) ?? "",
    ),
    planHealth: planHealthOf(data, payload),
    combinedSalary: roundToCents(household.totalCompensation),
    portfolioByTaxType: accounts.portfolioByTaxType,
    portfolioByTaxTypeByParentCat: accounts.portfolioByTaxTypeByParentCat,
    portfolioByAccount: accounts.portfolioByAccount,
    accountBreakdownByCategory: accounts.accountBreakdownByCategory,
    /** Contribution specs, and the active accounts none of them pays */
    ...projectionContributions(payload, nameMap),
    /** What the plan's first year saves over its whole year (null: retired). */
    planYearSaving: planYearSaving(baseEngineInput, today),
    /** Real-world contribution data derived from active paycheck/contribution accounts */
    realDefaults: {
      contributionRate: accounts.displayContribRate,
      taxSplits: Object.fromEntries(
        categoriesWithTaxPreference().map((cat) => [
          cat,
          contribByCategory[cat].rothFraction,
        ]),
      ),
      annualByCategory: Object.fromEntries(
        getAllCategories().map((cat) => [cat, contribByCategory[cat].annual]),
      ),
      employerMatchByCategory: accounts.employerMatchByCategory,
    },
    people: people.map((p) => ({
      id: p.id,
      name: p.name,
      birthYear: calendarYear(p.dateOfBirth),
    })),
    returnRateSummary: returnRateSummary(plan.relevantReturnRates, household),
    /** DB-stored overrides for salary/budget CRUD in the UI */
    dbSalaryOverrides: household.salaryOverrideRows.map((o) => ({
      id: o.id,
      personId: o.personId,
      projectionYear: o.projectionYear,
      overrideSalary: toNumber(o.overrideSalary),
      contributionProfileId: o.contributionProfileId ?? null,
      salaryProfileId: o.salaryProfileId ?? null,
      notes: o.notes,
    })),
    salaryByPerson: household.salaryByPerson,
    dbBudgetOverrides: plan.budgetOverrideRows.map((o) => ({
      id: o.id,
      profileId: o.profileId,
      projectionYear: o.projectionYear,
      overrideMonthlyBudget: toNumber(o.overrideMonthlyBudget),
      notes: o.notes,
    })),
    primaryPersonId: household.primaryPerson.id,
    settings: projectionSettings(payload),
    perPersonSettings: household.perPersonSettings,
    annualExpenses: plan.accumulationExpenses,
    accumulationBudgetProfileId: plan.accProfile?.id ?? null,
    accumulationBudgetColumn: plan.accCol,
    decumulationBudgetProfileId: plan.decProfile?.id ?? null,
    decumulationBudgetColumn: plan.decCol,
    /** The Retirement budget's typed yearly amount; null when it is the profile's total. */
    decumulationExpenseOverride: plan.retirementBudget.annualExpenses ?? null,
    /** The working years' typed yearly amount; null when they spend the budget's lines. */
    accumulationExpenseOverride: plan.accumulationTyped
      ? plan.accumulationExpenses
      : null,
    accumulationExpenses: plan.accumulationExpenses,
    decumulationExpenses: plan.decumulationExpenses,
    budgetProfileSummaries: plan.budgetProfileSummaries,
    /** Unique bracket rates from DB tax brackets for Roth conversion dropdown presets. */
    rothConversionPresets: plan.rothConversionPresets,
    /** Brokerage goals for the brokerage page */
    brokerageGoals: data.brokerageGoalRows.map((g) => ({
      id: g.id,
      name: g.name,
      targetAmount: toNumber(g.targetAmount),
      targetYear: g.targetYear,
      priority: g.priority,
    })),
  };
}
