/** The parts of a projection response that need no engine run: what the
 *  Retirement, tax and brokerage pages read beside the result. */
import { calendarYear } from "@/lib/utils/date";
import { planStartOf } from "@/lib/pure/household/household-timeline";
import { jobYearsNote } from "@/lib/pure/household/profiles";
import { storedRothOverlay } from "@/lib/config/roth-bracket-overlay";
import { buildAccumulationOrder } from "@/lib/pure/contributions/accumulation-order";
import { growingPay } from "@/lib/pure/retirement/growing-pay";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import {
  accumulationAverageRate,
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
  knownSavedRouting,
  type prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { projectionContributions } from "@/server/services/projection/projection-contributions";
import {
  growthAboveShipped,
  growthRateSource,
} from "@/server/services/simulation/growth-model";
import { simulationGrowth } from "@/server/services/simulation/simulation-centre";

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
export function projectionSettings(payload: Payload) {
  const {
    settings,
    planWithdrawalsStartAge,
    planEndAge,
    baseEngineInput,
    filingStatus,
    distributionTaxRates,
    householdPerson,
  } = payload;
  const savedRouting = knownSavedRouting(settings);
  return {
    // The plan's ages, on the same scale as each row's age. Not anyone's
    // setting: the household person's are ownRetirementAge / ownEndAge.
    retirementAge: planWithdrawalsStartAge,
    endAge: planEndAge,
    retirementYear: baseEngineInput.retirementYear,
    ownRetirementAge: householdPerson.retirementAge,
    ownEndAge: householdPerson.endAge,
    annualInflation: settings.annualInflation,
    // With the rate, all a view's Today's $ needs (`runDeflator`).
    planStart: planStartOf(baseEngineInput.asOfDate),
    inflationHeld: settings.inflationHeld,
    spendingRaise: settings.spendingRaise,
    // The household person's raise rate (a save sends it back for them).
    salaryAnnualIncrease:
      householdPerson.salaryAnnualIncrease == null
        ? null
        : String(householdPerson.salaryAnnualIncrease),
    // app_settings["brokerage_contribution_increase"] from the server-resolved
    // payload, so the assumptions report can state it.
    brokerageContributionIncrease: baseEngineInput.brokerageContributionRamp,
    personId: settings.personId,
    // Client writes scope back to the profile these values came from, not the
    // globally-active one (see retirementSettings.upsert).
    profileId: settings.profileId,
    returnAfterRetirement: settings.returnAfterRetirement,
    salaryCap: settings.salaryCap,
    // The viewed profile's FI rate (the FI target's), as a number.
    fiRate: payload.fiRate,
    taxMultiplier: settings.taxMultiplier,
    grossUpForTaxes: settings.grossUpForTaxes,
    rothBracketTarget: settings.rothBracketTarget,
    rothBracketOverlay: storedRothOverlay(settings.rothBracketOverlay),
    enableRothConversions: settings.enableRothConversions,
    rothConversionTarget: settings.rothConversionTarget,
    withdrawalStrategy: settings.withdrawalStrategy,
    discretionaryWithdrawalOrder: settings.discretionaryWithdrawalOrder,
    withdrawalRoutingMode: settings.withdrawalRoutingMode,
    // As the projection reads them: an account type this version doesn't
    // know left out (the page labels each category it shows).
    withdrawalOrder: savedRouting.withdrawalOrder,
    withdrawalSplits: savedRouting.withdrawalSplits,
    ...pickStrategyParamColumns(settings),
    rmdExcessHandling: settings.rmdExcessHandling,
    rmdExcessTargetPerformanceAccountId:
      settings.rmdExcessTargetPerformanceAccountId,
    qcdMaximize: settings.qcdMaximize,
    rmdSmoothingEnabled: settings.rmdSmoothingEnabled,
    rmdSmoothingMaxBracketTarget: settings.rmdSmoothingMaxBracketTarget,
    socialSecurityMonthly: householdPerson.socialSecurityMonthly,
    ssStartAge: householdPerson.ssStartAge,
    enableIrmaaAwareness: settings.enableIrmaaAwareness,
    irmaaOnTopOfBudget: settings.irmaaOnTopOfBudget,
    gapYearStopSaving: settings.gapYearStopSaving,
    gapYearDraws: settings.gapYearDraws,
    enableAcaAwareness: settings.enableAcaAwareness,
    householdSize: settings.householdSize,
    filingStatus,
    filingStatusExplicit: settings.filingStatus ?? null,
    standardDeduction: distributionTaxRates.standardDeduction ?? null,
  };
}

/** The return-rate schedule by age, and its rates at and around retirement. */
export function returnRateSummary(
  relevantReturnRates: Payload["relevantReturnRates"],
  currentAge: number,
  planWithdrawalsStartAge: number,
) {
  const schedule = relevantReturnRates.map((r) => {
    const ageMatch = r.label.match(/(\d+)/);
    return { age: ageMatch ? Number(ageMatch[1]) : 0, rate: r.rate };
  });
  // The rate the engine uses at an age: the last row at or before it.
  const rows = schedule.map((r) => [r.age, r.rate] as const);
  return {
    currentRate: schedule[0]?.rate ?? null,
    retirementRate: returnRateAtAge(rows, planWithdrawalsStartAge),
    postRetirementRate: returnRateAtAge(rows, planWithdrawalsStartAge + 1),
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
  const {
    primaryPerson,
    people,
    activeContribs,
    age,
    planWithdrawalsStartAge,
    totalCompensation,
    portfolioByTaxType,
    portfolioByTaxTypeByParentCat,
    portfolioByAccount,
    accountBreakdownByCategory,
    contribByCategory,
    employerMatchByCategory,
    salaryByPerson,
    salaryOverrideRows,
    budgetOverrideRows,
    perPersonSettings,
    budgetProfileSummaries,
    relevantReturnRates,
    displayContribRate,
    accumulationExpenses,
    accumulationTyped,
    decumulationExpenses,
    accProfile,
    accCol,
    decProfile,
    decCol,
    retirementBudget,
    irsGroupLimits,
    rothConversionPresets,
    baseEngineInput,
    growthModel,
  } = payload;
  // Projection health inputs — derived inputs
  // the PlanHealthCard needs for contribution-order and glide-path
  // warnings. Implementation lives in accumulation-order.ts and stock-share.ts.
  const accumulationOrder = buildAccumulationOrder(activeContribs);
  const currentStockAllocationPercent = computeCurrentStockAllocationPercent(
    { mix: growthModel.mix, classBucketRows: data.classBucketRows },
    age,
  );
  // portfolioAccountLabel wants id → name, for the contributionSpecs
  // perf-account-label fallback below.
  const nameMap = new Map(people.map((p) => [p.id, p.name] as const));

  return {
    /** Job start/end dates the projection counts in whole years, except a job
     *  ending in the retirement year, which counts its months. */
    jobYearsNote: jobYearsNote(
      baseEngineInput.workingYearsByPerson ?? {},
      (id) => nameMap.get(id) ?? "",
    ),
    planHealth: {
      currentAge: age,
      accumulationOrder,
      currentStockAllocationPercent,
      growthAboveShipped: growthAboveShipped(growthModel, baseEngineInput),
      growingPay: growingPay(
        baseEngineInput,
        salaryByPerson,
        perPersonSettings,
      ),
    },
    combinedSalary: roundToCents(totalCompensation),
    /** Each limit group's household limit, shared limits counted once. */
    irsGroupLimits,
    portfolioByTaxType,
    portfolioByTaxTypeByParentCat,
    portfolioByAccount,
    accountBreakdownByCategory,
    /** Contribution specs, and the active accounts none of them pays */
    ...projectionContributions(payload, nameMap),
    /** Real-world contribution data derived from active paycheck/contribution accounts */
    realDefaults: {
      contributionRate: displayContribRate,
      taxSplits: Object.fromEntries(
        categoriesWithTaxPreference().map((cat) => [
          cat,
          contribByCategory[cat].rothFraction,
        ]),
      ),
      annualByCategory: Object.fromEntries(
        getAllCategories().map((cat) => [cat, contribByCategory[cat].annual]),
      ),
      employerMatchByCategory,
    },
    people: people.map((p) => ({
      id: p.id,
      name: p.name,
      birthYear: calendarYear(p.dateOfBirth),
    })),
    returnRateSummary: returnRateSummary(
      relevantReturnRates,
      age,
      planWithdrawalsStartAge,
    ),
    /** The Simulation grows at the Fixed-return plan's own rates. */
    simulationCentred:
      simulationGrowth(growthModel) === growthRateSource(growthModel),
    /** DB-stored overrides for salary/budget CRUD in the UI */
    dbSalaryOverrides: salaryOverrideRows.map((o) => ({
      id: o.id,
      personId: o.personId,
      projectionYear: o.projectionYear,
      overrideSalary: toNumber(o.overrideSalary),
      contributionProfileId: o.contributionProfileId ?? null,
      salaryProfileId: o.salaryProfileId ?? null,
      notes: o.notes,
    })),
    salaryByPerson,
    dbBudgetOverrides: budgetOverrideRows.map((o) => ({
      id: o.id,
      profileId: o.profileId,
      projectionYear: o.projectionYear,
      overrideMonthlyBudget: toNumber(o.overrideMonthlyBudget),
      notes: o.notes,
    })),
    primaryPersonId: primaryPerson.id,
    settings: projectionSettings(payload),
    perPersonSettings,
    annualExpenses: accumulationExpenses,
    accumulationBudgetProfileId: accProfile?.id ?? null,
    accumulationBudgetColumn: accCol,
    decumulationBudgetProfileId: decProfile?.id ?? null,
    decumulationBudgetColumn: decCol,
    /** The Retirement budget's typed yearly amount; null when it is the profile's total. */
    decumulationExpenseOverride: retirementBudget.annualExpenses ?? null,
    /** The working years' typed yearly amount; null when they spend the budget's lines. */
    accumulationExpenseOverride: accumulationTyped
      ? accumulationExpenses
      : null,
    accumulationExpenses,
    decumulationExpenses,
    budgetProfileSummaries,
    /** Unique bracket rates from DB tax brackets for Roth conversion dropdown presets. */
    rothConversionPresets,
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
