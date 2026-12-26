/** The nest egg reading: retirement money at the retirement age (now, once retired) and at the
 *  plan's end, as the Retirement hero and Dashboard show them: the Simulation's band at that age
 *  beside the fixed-return figure, in today's and nominal dollars. */
import { RETIREMENT_PAGE_PARENT } from "@/lib/config/retirement-page-view";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import {
  runDeflator,
  simulationDollars,
  type Deflate,
  type PlanPrices,
} from "@/lib/pure/simulation/dollars";
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";
import type {
  ProjectionNotConfigured,
  SimulationNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import { yearOfPlanAge } from "@/lib/pure/household/plan-age";
import { planYear, type PlanPerson } from "@/lib/utils/plan-year";
import {
  baselineNestEgg,
  peakClosing,
  simulatedOrBaseline,
} from "./nest-egg-display";
import { filterYearByParentCategory } from "./parent-category-filter";
import { rowTotal } from "./row-total";

type Row = ProjectionResult["projectionByYear"][number];

/** The Projection at fixed returns with the plan's ages and inflation and the people it ran on,
 *  or why it isn't set up; and the run's notes (the page's own words). */
export type NestEggBaseline = { notes?: readonly string[] } & (
  | {
      result: Pick<ProjectionResult, "projectionByYear">;
      settings: { retirementAge: number } & PlanPrices;
      perPersonSettings: readonly PlanPerson[];
    }
  | { result: null; notConfigured?: ProjectionNotConfigured }
);

/** The Simulation's cached run for the plan's input, or a null result when none is cached or
 *  the Simulation isn't set up. */
export type NestEggPeek = {
  result:
    | (Pick<
        MonteCarloResult,
        "percentileBands" | "distributions" | "medianEndBalance" | "worstCase"
      > & { today: MonteCarloResult["today"] })
    | null;
  computedAt: string | null;
  notConfigured?: SimulationNotConfigured;
};

type Dollars = { today: number; nominal: number };
type Bands = MonteCarloResult["percentileBands"];

/** The median and middle half at `age`, as the pages pick them; null with no band there. */
function rangeAt(bands: Bands, age: number) {
  const shown = simulatedOrBaseline({
    bands,
    baseline: 0,
    targetAge: age,
    personFiltered: false,
  });
  return shown.kind === "simulated"
    ? { median: shown.median, low: shown.low, high: shown.high }
    : null;
}

/** One age's figures: the fixed-return figure (null with no Projection row at that age) and the
 *  Simulation's range (null with no run or no band at that age), each in both dollars. */
function pointAt(
  first: Pick<Row, "year" | "age">,
  bands: { today: Bands; nominal: Bands } | null,
  age: number,
  fixed: Dollars | null,
) {
  const today = bands && rangeAt(bands.today, age);
  const nominal = bands && rangeAt(bands.nominal, age);
  return {
    age,
    year: yearOfPlanAge(first, age),
    baseline: fixed,
    simulated: today && nominal ? { today, nominal } : null,
  };
}

/** The fixed-return nest egg at the retirement age (today's age once retired), in its year's
 *  dollars and in today's: the row's closing balance. Null when the run has no row at that age. */
export function fixedNestEggAtRetirement(
  rows: readonly Pick<Row, "year" | "age" | "retirementBalance">[],
  retirementAge: number,
  deflate: Deflate,
) {
  const first = rows[0];
  const at = first && baselineNestEgg(rows, Math.max(retirementAge, first.age));
  if (!first || !at) return null;
  return {
    year: at.year,
    nominal: at.nominal,
    today: deflate(at.nominal, at.year, "end"),
  };
}

export function nestEggReadingOf(baseline: NestEggBaseline, peek: NestEggPeek) {
  const run = peek.result;
  const simulated = run
    ? { ranAt: peek.computedAt }
    : peek.notConfigured
      ? { absent: "notConfigured" as const, why: peek.notConfigured }
      : { absent: "notRun" as const };
  const notes = baseline.notes ?? [];
  const rows = baseline.result?.projectionByYear ?? [];
  const first = rows[0];
  const last = rows.at(-1);
  if (!baseline.result || !first || !last)
    return {
      topic: "nestEgg" as const,
      today: null,
      baseline: {
        absent: "notConfigured" as const,
        why: baseline.result ? null : (baseline.notConfigured ?? null),
      },
      simulated,
      leads: "none" as const,
      sentence: null,
      atRetirement: null,
      atEnd: null,
      peak: null,
      notes,
    };
  const { settings, perPersonSettings: people } = baseline;
  const deflate = runDeflator(settings);
  // Today's bands come from the Simulation's own per-trial deflation, never the plan's rate.
  const bands = run && {
    today: simulationDollars(run, "real").percentileBands,
    nominal: run.percentileBands,
  };
  // Already retired: this year's close, at today's age.
  const targetAge = Math.max(settings.retirementAge, first.age);
  const atAge = fixedNestEggAtRetirement(rows, settings.retirementAge, deflate);
  const retirement = pointAt(
    first,
    bands,
    targetAge,
    atAge && { today: atAge.today, nominal: atAge.nominal },
  );
  // The end balance is the last row's money in the page's view (retirement accounts only).
  const endRow = filterYearByParentCategory(last, RETIREMENT_PAGE_PARENT);
  const closing = rowTotal(endRow);
  const end = pointAt(first, bands, last.age, {
    today: deflate(closing, last.year, "end"),
    nominal: closing,
  });
  const withAges = <P extends { year: number }>(point: P) => ({
    ...point,
    when: planYear(point.year, people),
  });
  // The Peak Balance over the same money; each dollars can peak in its own year.
  const shown = rows.map((row) => ({
    year: row.year,
    nominal: rowTotal(filterYearByParentCategory(row, RETIREMENT_PAGE_PARENT)),
  }));
  const peak = {
    today: withAges(
      peakClosing(shown, (r) => deflate(r.nominal, r.year, "end")),
    ),
    nominal: withAges(peakClosing(shown, (r) => r.nominal)),
  };
  return {
    topic: "nestEgg" as const,
    /** The plan's first year and everyone's age then. */
    today: planYear(first.year, people),
    baseline: { alreadyRetired: first.age >= settings.retirementAge },
    simulated,
    /** The Simulation's range leads where the pages show it: a run with a band at the age. */
    leads: retirement.simulated
      ? ("simulated" as const)
      : ("baseline" as const),
    sentence: null,
    atRetirement: withAges(retirement),
    atEnd: withAges(end),
    peak,
    notes,
  };
}

export type NestEggReading = ReturnType<typeof nestEggReadingOf>;
