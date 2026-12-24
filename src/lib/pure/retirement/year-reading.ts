/** One Projection year as the chart's year box reads it: Simulation figures, the fixed-return
 *  plan, plan rates beside median draws, flows and warnings. Dollars are the caller's: `deflate`
 *  and the band are in the same dollars. */
import {
  salaryRaises,
  type SalaryRaises,
} from "@/lib/pure/household/raise-rates";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import type { PlanYear } from "@/lib/utils/plan-year";
import { clampPostRetirementRaise } from "@/lib/pure/simulation/inflation-rate";
import type { Deflate } from "@/lib/pure/simulation/dollars";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { rowTotal } from "./row-total";
import { spendingGrowsByRaise } from "./strategy-spending";
import type { MonteCarloPercentileBand } from "@/lib/pure/simulation/monte-carlo.types";
import type { ExampleRuns } from "@/lib/pure/simulation/example-runs";

/** The Simulation band the page shows: the middle 50%, 80% or 90% of the runs. */
export type BandRange = "p25-p75" | "p10-p90" | "p5-p95";

/** A rate row: the plan's rate ("Your rate") and the Simulation's median draw that year. */
export type YearRate = {
  key: "return" | "inflation" | "salaryRaise" | "spendingRaise";
  /** Null: a spending raise that follows inflation, salary raises set by person, or none set. */
  yourRate: number | null;
  /** Each person's salary raise, only when they differ. */
  perPerson?: SalaryRaises["perPerson"];
  /** Null before a run, on a cached older run, or for a rate the Simulation doesn't draw. */
  simMedian: number | null;
};

export type YearReading = PlanYear & {
  retired: boolean;
  /** The fixed-return plan's balance at the year's end. */
  fixedReturnPlan: number;
  /** Null before a Simulation run. */
  simulated: {
    median: number;
    band: { range: BandRange; low: number; high: number };
    /** Share of runs whose return that year was below zero; null on a cached older run. */
    lostMoneyShare: number | null;
    /** Three real runs' balances (example-runs.ts); null on a cached older run or one of
     *  under 10 trials. */
    exampleRuns: ExampleRuns | null;
  } | null;
  rates: YearRate[];
  /** A paycheck is gone and accounts paid or spending was cut: what came in and went out. */
  gap: {
    payIn: number;
    fromAccounts: number;
    saved: number;
    spendingCut: number;
  } | null;
  /** Retirement years only. Zero means none that year. */
  flows: {
    withdrawal: number;
    socialSecurity: number;
    socialSecurityStarts: boolean;
    rmd: number;
    rmdStarts: boolean;
    qcd: number;
    /** Required withdrawal that couldn't be taken (excise tax exposure). */
    rmdShortfall: number;
    /** A material unmet need, with the parts the routing left out (each ≤ the whole; null when
     *  the engine gives none). */
    unmetNeed: {
      amount: number;
      basis?: "before_tax" | "after_tax";
      nonRetirement: number | null;
      penaltyAvoided: number | null;
    } | null;
    /** A strategy's guardrail or clamp action that year, as the engine names it. */
    strategyAction: string | null;
  } | null;
};

type RateText = string | null | undefined;
const rateOf = (v: RateText) => (v == null ? null : Number(v));

const bandEdges = (band: MonteCarloPercentileBand, range: BandRange) =>
  range === "p5-p95"
    ? { low: band.p5, high: band.p95 }
    : range === "p10-p90"
      ? { low: band.p10, high: band.p90 }
      : { low: band.p25, high: band.p75 };

type RetiredYear = Extract<EngineYearProjection, { phase: "decumulation" }>;

/** The first retirement year with Social Security, and with an RMD, as indices in `years`
 *  (-1: none). The chart pins and marks these years; the reading says they begin. */
export function milestoneIndices(years: readonly EngineYearProjection[]) {
  const first = (has: (y: RetiredYear) => boolean) =>
    years.findIndex((y) => y.phase === "decumulation" && has(y));
  return {
    socialSecurity: first((y) => y.ssIncome > 0),
    rmd: first((y) => y.rmdAmount > 0),
  };
}

/** The plan's settings, people and years, read once; returns one year's reading. */
export function yearReadingsOf(plan: {
  settings: {
    annualInflation: string;
    spendingRaise?: RateText;
    salaryAnnualIncrease?: RateText;
    withdrawalStrategy: string;
  };
  perPersonSettings: Parameters<typeof salaryRaises>[1];
  /** A year with every person's age, by `planYear`. */
  planYearOf: (year: number) => PlanYear;
  years: readonly EngineYearProjection[];
}) {
  const { settings, years } = plan;
  const inflation = Number(settings.annualInflation);
  const usesRaise = spendingGrowsByRaise(
    runningStrategyConfig(settings.withdrawalStrategy).spendingRule,
  );
  const storedRaise = rateOf(settings.spendingRaise);
  const spendingRaise =
    storedRaise === null ? null : clampPostRetirementRaise(storedRaise);
  const salary = salaryRaises(
    rateOf(settings.salaryAnnualIncrease),
    plan.perPersonSettings,
  );
  const firsts = milestoneIndices(years);
  const ssStartYear = years[firsts.socialSecurity]?.year;
  const rmdStartYear = years[firsts.rmd]?.year;

  return (
    yearRow: EngineYearProjection,
    view: {
      /** A person-filtered year's balance; otherwise the table's row total. */
      personBalance?: number;
      band: MonteCarloPercentileBand | undefined;
      range: BandRange;
      deflate: Deflate;
    },
  ): YearReading => {
    const { band, range } = view;
    const year = yearRow.year;
    const shown = (value: number) => view.deflate(value, year);
    const shownPart = (value: number | undefined) =>
      value === undefined ? null : shown(value);
    const drawn = band?.assumptions;
    const retired = yearRow.phase === "decumulation";
    const raise: YearRate[] = !retired
      ? [
          {
            key: "salaryRaise",
            yourRate: salary.rate,
            ...(salary.perPerson && { perPerson: salary.perPerson }),
            simMedian: null,
          },
        ]
      : [
          {
            // Every strategy's Retirement budget grows by it; trials draw it for a raise strategy.
            key: "spendingRaise",
            yourRate: spendingRaise,
            // Following inflation, the raise is the inflation draw: no second median.
            simMedian:
              spendingRaise === null || !usesRaise
                ? null
                : (drawn?.inflation?.raise?.p50 ?? null),
          },
        ];
    return {
      ...plan.planYearOf(year),
      retired,
      fixedReturnPlan: view.deflate(
        view.personBalance ?? rowTotal(yearRow),
        year,
        "end",
      ),
      simulated: band
        ? {
            median: band.p50,
            band: { range, ...bandEdges(band, range) },
            lostMoneyShare: drawn?.lostMoneyShare ?? null,
            exampleRuns: band.exampleRuns ?? null,
          }
        : null,
      rates: [
        {
          key: "return",
          yourRate: yearRow.annualizedReturnRate,
          simMedian: drawn?.drawnReturn.p50 ?? null,
        },
        {
          key: "inflation",
          yourRate: inflation,
          simMedian: drawn?.inflation?.rate.p50 ?? null,
        },
        ...raise,
      ],
      gap:
        yearRow.phase === "accumulation" &&
        yearRow.gapDraw &&
        (yearRow.gapDraw.withdrawal > 0 || yearRow.gapDraw.spendingCut > 0)
          ? {
              payIn: shown(yearRow.gapDraw.pay + yearRow.gapDraw.ssIncome),
              fromAccounts: shown(yearRow.gapDraw.withdrawal),
              saved: shown(yearRow.totalEmployee + yearRow.totalEmployer),
              spendingCut: shown(yearRow.gapDraw.spendingCut),
            }
          : null,
      flows:
        yearRow.phase === "decumulation"
          ? {
              withdrawal: shown(yearRow.totalWithdrawal),
              socialSecurity: shown(yearRow.ssIncome),
              socialSecurityStarts: year === ssStartYear,
              rmd: shown(yearRow.rmdAmount),
              rmdStarts: year === rmdStartYear,
              qcd: shown(yearRow.qcdAmount),
              rmdShortfall: shown(yearRow.rmdShortfallAmount),
              unmetNeed:
                yearRow.unmetNeedMaterial && yearRow.unmetNeed !== undefined
                  ? {
                      amount: shown(yearRow.unmetNeed),
                      basis: yearRow.unmetNeedBasis,
                      nonRetirement: shownPart(yearRow.nonRetirementShortfall),
                      penaltyAvoided: shownPart(
                        yearRow.penaltyAvoidedShortfall,
                      ),
                    }
                  : null,
              strategyAction: yearRow.strategyAction,
            }
          : null,
    };
  };
}
