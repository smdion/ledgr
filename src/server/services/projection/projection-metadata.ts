/** The parts of a projection response that need no engine run: what the
 *  Retirement, tax and brokerage pages read beside the result. */
import { calendarYear } from "@/lib/utils/date";
import { jobYearsNote } from "@/lib/pure/household/profiles";
import { storedRothOverlay } from "@/lib/config/roth-bracket-overlay";
import { buildAccumulationOrder } from "@/lib/pure/contributions/accumulation-order";
import { computeCurrentStockAllocationPercent } from "@/lib/pure/simulation/stock-share";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";
import { toNumber } from "@/lib/utils/numbers";
import {
  getAllCategories,
  categoriesWithTaxPreference,
  moneyParent,
} from "@/lib/config/account-types";
import { taxTypeLabel, withHsaCoverage } from "@/lib/config/display-labels";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import { portfolioTaxTypeOf } from "@/lib/config/tax-treatment-buckets";
import {
  strategyParamFields,
  type StrategyParamColumn,
} from "@/lib/config/withdrawal-strategies";
import { buildContributionDisplaySpecs } from "@/lib/pure/contributions/display-specs";
import { limitCoverage } from "@/lib/pure/contributions/limit-coverage";
import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";
import { contributionGrowth, specOwners } from "@/lib/pure/engine";
import {
  knownSavedRouting,
  type prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { growthAboveShipped } from "@/server/services/simulation/growth-model";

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

/** Per-account contribution specs used for projection, each with its
 *  parent category, account display name and the owners of the parts it
 *  pays (`specOwners`: none for a joint part, null when unsettled). */
export function projectionContributionSpecs(
  payload: Payload,
  nameMap: Map<number, string>,
) {
  const {
    activeContribs,
    people,
    activeJobs,
    jobSalaries,
    perfCategoryMap,
    perfAccountMap,
    accountBreakdownByCategory,
    baseEngineInput,
    limits,
  } = payload;
  const owners = specOwners(
    baseEngineInput.individualAccounts,
    baseEngineInput,
  );
  const { filingStatus } = baseEngineInput.irsLimitCaps;
  const coverageRows = baseEngineInput.contributionSpecs.map((s) => ({
    personId: s.personId ?? null,
    accountType: s.category,
    hsaCoverageType: s.hsaCoverageType ?? null,
  }));
  return buildContributionDisplaySpecs(
    activeContribs,
    people,
    activeJobs,
    jobSalaries,
    limits,
  ).map(({ id, personId, ...rest }) => {
    // parentCategory from the linked performance account, looked up by the row's
    // stable id (personId/ownerName are null for every joint row).
    const contribution = activeContribs.find((c) => c.id === id);
    // As the cap pass reads it: the engine's specs and filing status.
    const coverage = limitCoverage(rest.category, filingStatus, coverageRows);
    const parentCategory =
      contribution?.parentCategory ??
      (contribution?.performanceAccountId
        ? perfCategoryMap.get(contribution.performanceAccountId)
        : undefined);
    // Match to portfolio account display name using same cascade as engine
    const matchTaxType =
      portfolioTaxTypeOf(rest.taxTreatment) ?? rest.taxTreatment;
    const catAccounts = accountBreakdownByCategory[rest.category] ?? [];
    const exactOwner = (a: { ownerPersonId?: number; ownerName?: string }) =>
      a.ownerPersonId != null && personId != null
        ? a.ownerPersonId === personId
        : a.ownerName === rest.ownerName;
    const noOwner = (a: { ownerPersonId?: number; ownerName?: string }) =>
      a.ownerPersonId === undefined && a.ownerName === undefined;
    // No stored parent is Retirement money (moneyParent), not a wildcard.
    const parentCatMatch = (a: { parentCategory?: string }) =>
      moneyParent(a.parentCategory) === moneyParent(parentCategory);
    const matchedAccount =
      catAccounts.find(
        (a) => exactOwner(a) && a.taxType === matchTaxType && parentCatMatch(a),
      ) ??
      catAccounts.find(
        (a) => noOwner(a) && a.taxType === matchTaxType && parentCatMatch(a),
      ) ??
      catAccounts.find((a) => exactOwner(a) && parentCatMatch(a)) ??
      catAccounts.find(
        (a) => (exactOwner(a) || noOwner(a)) && parentCatMatch(a),
      );
    // Fallback: the linked performance account's display name via the shared
    // precedence rule (portfolio-labels.ts), so this row's own owner (personId)
    // wins over a joint master's ownershipType.
    const perfAccount = contribution?.performanceAccountId
      ? perfAccountMap.get(contribution.performanceAccountId)
      : undefined;
    const perfFallback = perfAccount
      ? portfolioAccountLabel(perfAccount, perfAccount, personId, nameMap)
      : undefined;
    return {
      ...rest,
      personId,
      accountOwnerPersonIds: owners.get(id),
      parentCategory,
      // Prefer perf account name, fall back to portfolio match name
      accountDisplayName: perfFallback ?? matchedAccount?.name,
      // Its tax type, with the row's stored coverage and the coverage its cap is sized at.
      taxTypeText: withHsaCoverage(
        taxTypeLabel(matchTaxType),
        coverage.matters ? (contribution?.hsaCoverageType ?? null) : null,
        coverage.matters ? coverage.limitFor(personId) : null,
      ),
      // What the engine grows the row's yearly amount with (its account's scaling).
      growth: contributionGrowth({
        ...rest,
        contributionScaling: perfAccount?.contributionScaling,
      }),
    };
  });
}

/** The plan's settings as the assumptions band reads and writes them. */
export function projectionSettings(payload: Payload) {
  const {
    settings,
    planRetirementAge,
    planEndAge,
    baseEngineInput,
    filingStatus,
    distributionTaxRates,
    perPersonSettings,
    householdPerson,
  } = payload;
  // The row's own person's raise rate (a save sends it back for them).
  const own = perPersonSettings.find((p) => p.personId === settings.personId);
  const savedRouting = knownSavedRouting(settings);
  return {
    // The plan's ages, on the same scale as each row's age. Not anyone's
    // setting: the row's own ages are ownRetirementAge / ownEndAge.
    retirementAge: planRetirementAge,
    endAge: planEndAge,
    retirementYear: baseEngineInput.retirementYear,
    ownRetirementAge: householdPerson.retirementAge,
    ownEndAge: householdPerson.endAge,
    annualInflation: settings.annualInflation,
    postRetirementInflation: settings.postRetirementInflation,
    salaryAnnualIncrease: own?.salaryAnnualIncrease ?? null,
    // app_settings["brokerage_contribution_increase"] from the server-resolved
    // payload, so the assumptions report can state it.
    brokerageContributionIncrease: baseEngineInput.brokerageContributionRamp,
    personId: settings.personId,
    // Client writes scope back to the profile these values came from, not the
    // globally-active one (see retirementSettings.upsert).
    profileId: settings.profileId,
    returnAfterRetirement: settings.returnAfterRetirement,
    salaryCap: settings.salaryCap,
    withdrawalRate: settings.withdrawalRate,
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
  planRetirementAge: number,
) {
  const schedule = relevantReturnRates.map((r) => {
    const ageMatch = r.label.match(/(\d+)/);
    return { age: ageMatch ? Number(ageMatch[1]) : 0, rate: r.rate };
  });
  const accRates = schedule.filter((r) => r.age <= planRetirementAge);
  // The rate the engine uses at an age: the last row at or before it.
  const rows = schedule.map((r) => [r.age, r.rate] as const);
  return {
    currentRate: schedule[0]?.rate ?? null,
    retirementRate: returnRateAtAge(rows, planRetirementAge),
    postRetirementRate: returnRateAtAge(rows, planRetirementAge + 1),
    /** Null with no rate before retirement: missing, never a made-up rate. */
    avgAccumulation: safeDivide(
      sumBy(accRates, (r) => r.rate),
      accRates.length,
      null,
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
    planRetirementAge,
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
    selectedScenario,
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
    },
    combinedSalary: roundToCents(totalCompensation),
    /** Each limit group's household limit, shared limits counted once. */
    irsGroupLimits,
    portfolioByTaxType,
    portfolioByTaxTypeByParentCat,
    portfolioByAccount,
    accountBreakdownByCategory,
    /** Per-account contribution specs used for projection (shared helper) */
    contributionSpecs: projectionContributionSpecs(payload, nameMap),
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
    selectedScenario: selectedScenario
      ? {
          distributionTaxRateTraditional:
            selectedScenario.distributionTaxRateTraditional,
          distributionTaxRateRoth: selectedScenario.distributionTaxRateRoth,
          distributionTaxRateBrokerage:
            selectedScenario.distributionTaxRateBrokerage,
        }
      : null,
    returnRateSummary: returnRateSummary(
      relevantReturnRates,
      planRetirementAge,
    ),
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
