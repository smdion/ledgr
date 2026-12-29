import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { ageStepAt } from "@/server/services/projection/engine-payload/age-steps";
import { moveProblem } from "@/lib/pure/retirement/relocation-move-verdict";
import { calculateProjection } from "@/lib/pure/engine";
import { planStartOf } from "@/lib/pure/household/household-timeline";
import { toNumber } from "@/lib/utils/numbers";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import {
  buildDecumulationDefaults,
  resolveProjectionOverrides,
  setupNotes,
} from "@/server/services/projection/projection-run";
import { relocationFiTargets } from "@/lib/pure/net-worth/fi-target";
import { activeFiSpendingMode } from "@/lib/pure/net-worth/fi-basis";
import { fiSpendingFromPayload } from "@/server/services/net-worth/fi-spending";
import {
  precomputePurchases,
  steadyStateMonthly,
} from "@/lib/pure/retirement/relocation";
import type * as Relocation from "@/lib/pure/retirement/relocation.types";
import { earliestSafeMove } from "@/lib/pure/retirement/relocation-earliest-move";
import { relocationMove } from "@/lib/pure/retirement/relocation-move";
import { cachedEarliestMove } from "@/server/services/projection/earliest-move-cache";
import {
  relocationExpenseSchedule,
  type TypedAmounts,
} from "@/lib/pure/retirement/relocation-spending";
import {
  purchaseCash,
  purchaseImpactByYear,
} from "@/lib/pure/retirement/relocation-purchase-cash";
import {
  annualScenarioAmounts,
  scenarioYearAdjustments,
} from "./relocation-adjustments";
import { refusedRelocation } from "./relocation-refusal";

export async function computeRelocationFiProjection(
  ctx: { db: Db; scope: RequestScope },
  input: TypedAmounts & {
    currentProfileId: number;
    currentBudgetColumn: number;
    currentContributionProfileId: number | null;
    relocationProfileId: number;
    relocationBudgetColumn: number;
    relocationContributionProfileId: number | null;
    salaryProfileId: number | null;
    yearAdjustments: Relocation.RelocationYearAdjustment[];
    largePurchases: Relocation.RelocationLargePurchase[];
    moveYear: number | null;
  },
) {
  // A scenario Relocation doesn't cover has no result: the page shows why in its place.
  const refused = await refusedRelocation(ctx.db, ctx.scope.asOf, input);
  if (refused) return { refused };
  // Each scenario runs on its own Contribution Profile (null: the active one) and
  // the shared Salary Profile; its payload reads the ids its data was read under.
  const profilesFor = (contributionProfileId: number | null) => ({
    salaryProfileId: input.salaryProfileId ?? undefined,
    contributionProfileId: contributionProfileId ?? undefined,
  });
  const currentProfiles = profilesFor(input.currentContributionProfileId);
  const relocProfiles = profilesFor(input.relocationContributionProfileId);
  const [currentData, relocData] = await Promise.all([
    fetchRetirementData(ctx.db, currentProfiles, ctx.scope),
    fetchRetirementData(ctx.db, relocProfiles, ctx.scope),
  ]);

  // The Retirement page's saved overrides, so the current scenario matches its projection.
  const settingNotes: string[] = [];
  const {
    accumulationOverrides: dbAccumulationOverrides,
    decumulationOverrides: dbDecumulationOverrides,
  } = await resolveProjectionOverrides(ctx, {}, settingNotes);

  const currentProfile = currentData.allBudgetProfiles.find(
    (p) => p.id === input.currentProfileId,
  );
  const relocProfile = relocData.allBudgetProfiles.find(
    (p) => p.id === input.relocationProfileId,
  );
  if (!currentProfile || !relocProfile) return null;

  // Each payload spends its Budget Profile and column or its typed amount, on its own profiles.
  const typed = annualScenarioAmounts(input);
  const currentPayload = await buildEnginePayload(ctx.db, currentData, {
    asOf: ctx.scope.asOf,
    accumulationBudgetProfileId: currentProfile.id,
    accumulationBudgetColumn: input.currentBudgetColumn,
    accumulationExpenseOverride: typed.current,
  });
  if (!currentPayload) return null;
  // Not set up: a state the card words, not an engine throw.
  if (currentPayload.notConfigured)
    return { notConfigured: currentPayload.notConfigured };

  const relocPayload = await buildEnginePayload(ctx.db, relocData, {
    asOf: ctx.scope.asOf,
    accumulationBudgetProfileId: relocProfile.id,
    accumulationBudgetColumn: input.relocationBudgetColumn,
    accumulationExpenseOverride: typed.relocation,
  });
  if (!relocPayload) return null;
  const currentAnnualExpenses = currentPayload.accumulationExpenses;
  const relocationAnnualExpenses = relocPayload.accumulationExpenses;

  // No routing, order or splits keys: each scenario reads the stored `retirement_settings`.
  const clientDecumulationDefaults = {
    withdrawalTaxPreference: {},
  };

  const currentDecumulationDefaults = buildDecumulationDefaults(
    { ...currentPayload.settings, fiRate: currentPayload.fiRate },
    clientDecumulationDefaults,
    currentPayload.distributionTaxRates,
    settingNotes,
  );
  const relocDecumulationDefaults = buildDecumulationDefaults(
    { ...relocPayload.settings, fiRate: relocPayload.fiRate },
    clientDecumulationDefaults,
    relocPayload.distributionTaxRates,
    settingNotes,
  );

  // With no override the engine inflates last year's expenses: each year from the first adjusted to retirement gets one.
  const purchasePrecomp = precomputePurchases(typed.largePurchases);
  const relocBase = relocPayload.baseEngineInput;
  const cash = purchaseCash(typed.largePurchases, relocBase);
  const currentAge = currentPayload.age;
  // The engine's year 0: the snapshot's year (relocationExpenseSchedule).
  const engineBaseYear = relocPayload.baseEngineInput.asOfDate.getFullYear();
  const resolved = await scenarioYearAdjustments(ctx, relocData, input);
  const relocExpensesFrom = relocationExpenseSchedule(
    relocBase,
    {
      annual: relocationAnnualExpenses,
      inflationRate: toNumber(relocPayload.settings.annualInflation),
    },
    resolved.adjustments,
    purchasePrecomp,
  );

  const affectedYears = [
    ...resolved.adjustments.map((a) => a.year),
    ...typed.largePurchases.map((p) => p.purchaseYear),
  ];
  const relocBudgetOverrides =
    affectedYears.length > 0
      ? relocExpensesFrom(Math.min(...affectedYears))
      : [];

  // Moving partway: ONE run from today on the current scenario, switching at moveYear to the
  // relocation's expenses, contribution profile and Retirement budget; so salary growth, inflation
  // and year-0 contributions keep counting from today.
  const currentBase = currentPayload.baseEngineInput;
  const movingCash = purchaseCash(typed.largePurchases, currentBase);
  // A ProfileSwitch doesn't carry routing/splits, so when the resolved relocation
  // Contribution Profile differs, it also gets a sticky-forward accumulation override
  // at the move year (the household's own overrides for that year still win).
  const relocProfileDiffers =
    relocData.contributionProfileRow?.id !==
    currentData.contributionProfileRow?.id;
  const withRelocationRouting = (moveYear: number) => {
    if (!relocProfileDiffers) return dbAccumulationOverrides;
    const d = relocBase.accumulationDefaults;
    return [
      {
        year: moveYear,
        routingMode: d.routingMode,
        accountOrder: d.accountOrder,
        accountSplits: d.accountSplits,
        taxSplits: d.taxSplits,
      },
      ...dbAccumulationOverrides,
    ].sort((a, b) => a.year - b.year);
  };
  const runMovingIn = (moveYear: number) =>
    calculateProjection({
      ...currentBase,
      budgetOverrides: [
        ...currentBase.budgetOverrides.filter((o) => o.year < moveYear),
        ...relocExpensesFrom(moveYear),
      ],
      profileSwitches: [
        ...(currentBase.profileSwitches ?? []).filter(
          (ps) => ps.year < moveYear,
        ),
        // The relocation profile capped by the move year's ages (its latest age step), never the current profile's.
        ageStepAt(relocPayload.activeAgeSteps, moveYear),
        ...(relocBase.profileSwitches ?? []).filter((ps) => ps.year > moveYear),
      ],
      // Every move after year 0 is in a working year: relocationRefusal takes no later one.
      decumulationAnnualExpenses: relocBase.decumulationAnnualExpenses,
      decumulationDefaults: relocDecumulationDefaults,
      ...movingCash.from(moveYear, withRelocationRouting(moveYear)),
      decumulationOverrides: dbDecumulationOverrides,
    });

  // The current run keeps its budgetOverrides; the relocation run takes the relocation's.
  const currentResult = calculateProjection({
    ...currentPayload.baseEngineInput,
    decumulationDefaults: currentDecumulationDefaults,
    accumulationOverrides: dbAccumulationOverrides,
    decumulationOverrides: dbDecumulationOverrides,
  });

  const relocResult = calculateProjection({
    ...relocPayload.baseEngineInput,
    budgetOverrides: relocBudgetOverrides,
    decumulationDefaults: relocDecumulationDefaults,
    ...cash.from(engineBaseYear, dbAccumulationOverrides),
    decumulationOverrides: dbDecumulationOverrides,
  });
  const leftOut = cash.leftOut(engineBaseYear);
  // The one run, and verdict, of a move in a year: by year 0, the relocation run.
  const moveRun = (moveYear: number) =>
    moveYear <= engineBaseYear ? relocResult : runMovingIn(moveYear);
  const purchaseImpact = purchaseImpactByYear(purchasePrecomp);
  const moveWorks = (y: number) =>
    moveProblem(moveRun(y), currentResult, y, purchaseImpact) === null;

  const currentAccRows = currentResult.projectionByYear.filter(
    (r) => r.phase === "accumulation",
  );
  const relocAccRows = relocResult.projectionByYear.filter(
    (r) => r.phase === "accumulation",
  );
  const currentBalanceAtRetirement =
    currentAccRows[currentAccRows.length - 1]?.retirementBalance ?? 0;
  const relocationBalanceAtRetirement =
    relocAccRows[relocAccRows.length - 1]?.retirementBalance ?? 0;

  // Both arms from one function and the current arm's payload, so the added nest egg compares like figures.
  const { allAppSettings, retProfiles: profiles } = currentData;
  const fiSpendingMode = activeFiSpendingMode(allAppSettings, profiles);
  const fiSpending = fiSpendingFromPayload(fiSpendingMode, currentPayload);
  const fiTargetsFor = (purchaseMonthlyCost: number) => {
    const relocation = relocationAnnualExpenses + purchaseMonthlyCost * 12;
    const spending = { current: currentAnnualExpenses, relocation };
    return relocationFiTargets(spending, fiSpending, relocPayload.fiRate);
  };
  // The search reads its target only when no move works: every purchase counts.
  const { relocation: everyPurchaseTarget } = fiTargetsFor(
    steadyStateMonthly(purchasePrecomp, purchasePrecomp),
  );

  const isViableNow = moveWorks(engineBaseYear);
  const adjustmentYears = new Set(resolved.adjustments.map((a) => a.year));

  // The search never reads input.moveYear, so it is cached by every value it reads
  // (moveRun's and the current run's inputs): a new move year reruns only the blend.
  const {
    earliestRelocateYear,
    earliestRelocateAge,
    recommendedPortfolioToRelocate,
  } = cachedEarliestMove(
    {
      currentBase,
      relocBase,
      relocationAgeSteps: relocPayload.activeAgeSteps,
      currentDecumulationDefaults,
      relocDecumulationDefaults,
      dbAccumulationOverrides,
      dbDecumulationOverrides,
      relocationAnnualExpenses,
      relocationInflation: relocPayload.settings.annualInflation,
      adjustments: resolved.adjustments,
      largePurchases: typed.largePurchases,
      relocProfileDiffers,
      everyPurchaseTarget,
      isViableNow,
      currentAge,
      portfolioTotal: currentPayload.portfolioTotal,
    },
    () =>
      earliestSafeMove(
        moveWorks,
        currentAccRows,
        everyPurchaseTarget,
        engineBaseYear,
        currentAge,
        currentPayload,
      ),
  );
  const planStart = planStartOf(relocBase.asOfDate);
  const annualInflation = toNumber(currentPayload.settings.annualInflation);
  const { reasons: moved, ...move } = relocationMove({
    plannedYear: input.moveYear,
    earliestYear: earliestRelocateYear,
    run: currentBase,
    yearZero: engineBaseYear,
    stay: currentResult,
    moveRun,
    accumulation: { current: currentAccRows, relocation: relocAccRows },
    adjustmentYears,
    skippedBy: cash.skippedBy,
    purchases: purchasePrecomp,
    fiTargetsFor,
    prices: { planStart, annualInflation },
  });

  // What building the two scenarios' inputs left out, each named once.
  const setup = setupNotes([currentBase, relocBase], settingNotes);
  return {
    currentBalanceAtRetirement,
    relocationBalanceAtRetirement,
    isViableNow,
    earliestRelocateAge,
    earliestRelocateYear,
    recommendedPortfolioToRelocate,
    ...move,
    annualInflation,
    planStart,
    notes: [...setup, ...typed.notes],
    reasons: [...typed.reasons, ...resolved.reasons, ...leftOut, ...moved],
  };
}
