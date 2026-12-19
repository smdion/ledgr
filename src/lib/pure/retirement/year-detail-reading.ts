/**
 * The year reading: one Projection year as the Retirement page's chart reads it, narrowed to the
 * page's view (retirement money only), in today's and nominal dollars, beside the cached
 * Simulation run. The chat words it; `yearReadingsOf` builds each dollar view.
 */
import { YEAR_READING_NOT_RUN } from "@/lib/config/display-labels/retirement-projection";
import {
  RETIREMENT_PAGE_BAND,
  RETIREMENT_PAGE_PARENT,
} from "@/lib/config/retirement-page-view";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import {
  runDeflator,
  simulationDollars,
  toTodaysDollars,
} from "@/lib/pure/simulation/dollars";
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import {
  planYear,
  type PlanPerson,
  type PlanYear,
} from "@/lib/utils/plan-year";
import { filterYearByParentCategory } from "./parent-category-filter";
import { yearReadingsOf } from "./year-reading";

type Plan = Parameters<typeof yearReadingsOf>[0];

/** The Projection at fixed returns with the settings and people it ran on, or why it isn't
 *  set up; and the run's notes (the page's own words). */
export type YearDetailBaseline = { notes?: readonly string[] } & (
  | {
      result: Pick<ProjectionResult, "projectionByYear">;
      settings: Plan["settings"];
      perPersonSettings: NonNullable<Plan["perPersonSettings"]> &
        readonly PlanPerson[];
    }
  | { result: null; notConfigured?: ProjectionNotConfigured }
);

/** The Simulation's cached run for the plan's input, or a null result when none is cached or
 *  the Simulation isn't set up. */
export type YearDetailPeek = {
  result:
    | (Pick<
        MonteCarloResult,
        "percentileBands" | "distributions" | "medianEndBalance" | "worstCase"
      > & { today: MonteCarloResult["today"] })
    | null;
  computedAt: string | null;
  notConfigured?: SimulationNotConfigured;
};

export function yearDetailReadingOf(
  baseline: YearDetailBaseline,
  peek: YearDetailPeek,
  year: number,
) {
  const run = peek.result;
  const simulated = run
    ? { ranAt: peek.computedAt }
    : peek.notConfigured
      ? { absent: "notConfigured" as const, why: peek.notConfigured }
      : { absent: "notRun" as const };
  const notes = baseline.notes ?? [];
  const none = <A>(absent: A, asOf: PlanYear | null = null) => ({
    topic: "year" as const,
    year,
    asOf,
    leads: "none" as const,
    baseline: absent,
    simulated,
    sentence: null,
    views: null,
    notes,
  });
  if (!baseline.result)
    return none({
      absent: "notConfigured" as const,
      why: baseline.notConfigured ?? null,
    });
  const years = baseline.result.projectionByYear.map((y) =>
    filterYearByParentCategory(y, RETIREMENT_PAGE_PARENT),
  );
  const first = years[0]?.year ?? null;
  const last = years.at(-1)?.year ?? null;
  const planYearOf = (at: number) => planYear(at, baseline.perPersonSettings);
  const withAges = (at: number | null) => (at === null ? null : planYearOf(at));
  const row = years.find((y) => y.year === year);
  if (!row)
    return none(
      {
        absent: "outOfRange" as const,
        first: withAges(first),
        last: withAges(last),
      },
      withAges(first),
    );

  const readingOf = yearReadingsOf({
    settings: baseline.settings,
    perPersonSettings: baseline.perPersonSettings,
    planYearOf,
    years,
  });
  const deflator = runDeflator(
    first,
    Number(baseline.settings.annualInflation),
  );
  // Today's band comes from the Simulation's own per-trial deflation, as the page's chart.
  const todayBands = run && simulationDollars(run, "real").percentileBands;
  const bandIn = (bands: typeof todayBands) =>
    bands ? bands.find((b) => b.year === year) : undefined;
  return {
    topic: "year" as const,
    year,
    asOf: withAges(first),
    // A run with no band for this year leaves only the fixed-return plan to lead it.
    leads: bandIn(todayBands) ? ("simulated" as const) : ("baseline" as const),
    baseline: { first, last },
    simulated,
    sentence: run || peek.notConfigured ? null : YEAR_READING_NOT_RUN,
    views: {
      today: readingOf(row, {
        band: bandIn(todayBands),
        range: RETIREMENT_PAGE_BAND,
        deflate: (value, at) => toTodaysDollars(value, at, deflator),
      }),
      nominal: readingOf(row, {
        band: bandIn(run && run.percentileBands),
        range: RETIREMENT_PAGE_BAND,
        deflate: (value) => value,
      }),
    },
    notes,
  };
}

export type YearDetailReading = ReturnType<typeof yearDetailReadingOf>;
