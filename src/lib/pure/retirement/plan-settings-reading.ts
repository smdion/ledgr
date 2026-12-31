/** The plan settings reading: the settings the fixed-return plan and the Simulation run on, and
 *  the fixed-return figures they explain (when Retirement money runs out, each account emptied,
 *  the first retirement year's budget). Settings, so no answer leads. */
import { getDisplayConfig } from "@/lib/config/account-types";
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import { taxTreatmentToShortLabel } from "@/lib/config/display-labels/tax-treatments";
import { parseReturnFilingStatus } from "@/lib/config/filing-status";
import {
  runningStrategyConfig,
  runningStrategyKey,
} from "@/lib/config/stored-withdrawal-strategy";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import { typedRetirementYear } from "@/lib/pure/household/household-timeline";
import { runDeflator, type PlanPrices } from "@/lib/pure/simulation/dollars";
import { clampPostRetirementRaise } from "@/lib/pure/simulation/inflation-rate";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import type { RateStretch } from "@/lib/pure/simulation/return-rate-breakpoints";
import { roundToCents } from "@/lib/utils/math";
import { toNumberOrNull } from "@/lib/utils/numbers";
import { planYear, type PlanPerson } from "@/lib/utils/plan-year";
import { budgetBuyingPower } from "./budget-buying-power";
import { buildStrategyParams } from "./projection-settings";
import { firstSpendingYear } from "./spending-years";
import { retirementBudgetUse, spendingGrowsByRaise } from "./strategy-spending";
import { yearOneRate } from "./year-one-rate";
import { yearlyRate } from "./yearly-rate";

type Settings = Readonly<Record<string, unknown>> &
  PlanPrices & {
    retirementYear: number;
    spendingRaise: string | null;
    withdrawalStrategy: string;
    filingStatus: string | null;
  };
type Person = PlanPerson & {
  retirementAge: number;
  salaryAnnualIncrease: string | null;
  socialSecurityPia: string | null;
};

/** The Projection at fixed returns with its settings, people and growth rates, or why it isn't
 *  set up; the run's notes and the Projection's warnings (the page's own words). */
export type PlanSettingsBaseline = {
  notes?: readonly string[];
  warnings?: readonly string[];
} & (
  | {
      result: Pick<
        ProjectionResult,
        | "projectionByYear"
        | "openingRetirementBalance"
        | "retirementDepletionYear"
        | "accountDepletions"
        | "firstDecumulationYearStatedNeed"
      >;
      settings: Settings;
      perPersonSettings: readonly Person[];
      returnRates: {
        currentRate: number | null;
        postRetirementRates: readonly RateStretch[];
        schedule: readonly { age: number; rate: number }[];
      };
    }
  | { result: null; notConfigured?: ProjectionNotConfigured }
);

/** The Simulation's inputs, present whenever it is set up, run or not, and its cached run. */
export type PlanSettingsPeek = {
  inputs: {
    /** The name of the profile's growth choice. */
    presetLabel: string;
    assetClasses: readonly { id: number; name: string }[];
    currentAllocation: Readonly<Record<number, number>>;
    blendedReturn: number;
    blendedVol: number;
    inflationRate: number;
    inflationRisk: { stdDev: number };
    spendingRaiseRate: number;
    withdrawalStrategy: string;
  } | null;
  /** The cached run; null or absent when it hasn't run. */
  result?: { worstCase: { deepestCut: number | null } } | null;
  notConfigured?: SimulationNotConfigured;
};

/** The Simulation's settings: the profile's growth choice, today's mix (classes above 0), blended
 *  return and volatility, inflation and its spread, and the budget's buying power in the plan's
 *  last year. Under a raise strategy, once run, also the deepest cut. */
function simulationOf(
  inputs: NonNullable<PlanSettingsPeek["inputs"]>,
  result: PlanSettingsPeek["result"],
  /** The first retirement year that spends (as the budget's year 1) and the plan's last. */
  span: { from?: { year: number }; to?: { year: number } },
  people: readonly PlanPerson[],
) {
  const mix = inputs.assetClasses.flatMap((c) => {
    const weight = inputs.currentAllocation[c.id];
    return weight !== undefined && weight > 0 ? [{ name: c.name, weight }] : [];
  });
  const strategy = runningStrategyConfig(
    runningStrategyKey(inputs.withdrawalStrategy),
  );
  const raises = spendingGrowsByRaise(strategy.spendingRule);
  const use = retirementBudgetUse(strategy.spendingRule);
  const { from: retired, to: last } = span;
  const raise = inputs.spendingRaiseRate;
  return {
    growthChoice: inputs.presetLabel,
    mix,
    blendedReturn: inputs.blendedReturn,
    blendedVolatility: inputs.blendedVol,
    inflation: inputs.inflationRate,
    inflationSpread: inputs.inflationRisk.stdDev,
    /** The Retirement budget grows by the raise under every strategy. */
    budgetBuyingPower:
      retired && last
        ? {
            share: budgetBuyingPower(
              raise,
              inputs.inflationRate,
              last.year - retired.year,
            ),
            raise,
            from: planYear(retired.year, people),
            to: planYear(last.year, people),
            /** A strategy whose spending the raise doesn't grow; null when it does. */
            spendingApart:
              use === "year_one_and_later"
                ? null
                : { strategy: strategy.label, use },
          }
        : null,
    cuts: !raises
      ? null
      : result
        ? { strategy: strategy.label, deepest: result.worstCase.deepestCut }
        : ("notRun" as const),
  };
}

export function planSettingsReadingOf(
  baseline: PlanSettingsBaseline,
  peek: PlanSettingsPeek,
) {
  const years = baseline.result?.projectionByYear ?? [];
  const spends = firstSpendingYear(years);
  const simulation = peek.inputs
    ? simulationOf(
        peek.inputs,
        peek.result,
        { from: spends, to: years.at(-1) },
        baseline.result ? baseline.perPersonSettings : [],
      )
    : null;
  const simulationAbsent =
    !peek.inputs && peek.notConfigured
      ? { absent: "notConfigured" as const, why: peek.notConfigured }
      : null;
  // The Social Security mark is both a note and a warning: each once.
  const notes = [
    ...new Set([...(baseline.notes ?? []), ...(baseline.warnings ?? [])]),
  ];
  const first = years[0];
  const common = {
    topic: "planSettings" as const,
    leads: "none" as const,
    sentence: null,
    simulation,
    simulationAbsent,
    /** Whose Social Security amount isn't entered; null when none is missing. */
    socialSecurityMark: baseline.result
      ? socialSecurityMark(baseline.perPersonSettings)
      : null,
    notes,
  };
  if (!baseline.result || !first)
    return {
      ...common,
      today: null,
      why: baseline.result ? null : (baseline.notConfigured ?? null),
      fixed: null,
    };
  const { result, settings, perPersonSettings: people, returnRates } = baseline;
  const inflation = Number(settings.annualInflation);
  const strategyKey = runningStrategyKey(settings.withdrawalStrategy);
  const strategy = runningStrategyConfig(strategyKey);
  const params = buildStrategyParams(settings)[strategyKey] ?? {};
  const raise = toNumberOrNull(settings.spendingRaise);
  const need = result.firstDecumulationYearStatedNeed;
  const budget =
    spends && need !== null
      ? {
          year: spends.year,
          nominal: roundToCents(yearlyRate(need, spends.proRateFraction)),
        }
      : null;
  const runsOut = result.retirementDepletionYear;
  return {
    ...common,
    today: planYear(first.year, people),
    why: null,
    fixed: {
      withdrawalsStart: planYear(settings.retirementYear, people),
      people: people.map((p) => ({
        name: p.name,
        retires: planYear(typedRetirementYear(p), people),
        salaryRaise: toNumberOrNull(p.salaryAnnualIncrease),
      })),
      inflation,
      // What the Retirement budget grows by under every strategy: "inflation" when none is set.
      spendingRaise:
        raise === null
          ? ("inflation" as const)
          : clampPostRetirementRaise(raise),
      returnNow: returnRates.currentRate,
      returnInRetirement: returnRates.postRetirementRates,
      returnTable: returnRates.schedule,
      firstYearRate: yearOneRate(result),
      strategy: {
        label: strategy.label,
        rule: strategy.spendingRule,
        params: strategy.paramFields.flatMap((field) => {
          const value = params[field.key];
          return value === undefined
            ? []
            : [
                {
                  label: field.label,
                  type: field.type,
                  whole: field.integer === true,
                  value,
                },
              ];
        }),
      },
      filingStatus: parseReturnFilingStatus(settings.filingStatus),
      runsOut: runsOut === null ? null : planYear(runsOut, people),
      // Each part of an account with a Traditional and a Roth part empties on its own.
      accountsEmptied: result.accountDepletions.map((d) => {
        const label = getDisplayConfig(d.category, d.subType).displayLabel;
        return {
          account: d.subType
            ? `${label} ${taxTreatmentToShortLabel(d.subType)}`
            : label,
          when: planYear(d.depletionYear, people),
        };
      }),
      budgetYearOne: budget
        ? {
            ...budget,
            today: roundToCents(
              runDeflator(settings)(budget.nominal, budget.year),
            ),
          }
        : null,
    },
  };
}

export type PlanSettingsReading = ReturnType<typeof planSettingsReadingOf>;
