/**
 * The building blocks every milestone judge shares: checkpoint and
 * savings-rate tests, first reached/projected years, and the result
 * builders for "reach this amount" and "growth beats a figure" milestones.
 */
import {
  CHECKPOINT_START_AGE,
  MONEY_GUY_NAPKIN_RETURN,
  MONEY_GUY_SAVINGS_RATE,
  type CheckpointSource,
  type IncomeCheckpoint,
  type MilestoneDefinition,
} from "@/lib/config/milestones";
import {
  MILESTONE_BY_ID,
  type BuiltInMilestoneId,
} from "@/lib/config/milestone-definitions";
import { SAVINGS_RATE_DECIMALS } from "@/lib/constants";
import { pricesAt, type PlanPrices } from "@/lib/pure/simulation/dollars";
import { formatCurrency } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import { roundedPercentPoints } from "@/lib/utils/percent";
import type {
  MilestoneInput,
  MilestoneProjection,
  MilestoneProjectionYear,
  MilestoneResult,
  MilestoneValue,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

/** The money a checkpoint table measures: Money Guy counts liquid
 *  investments (retirement + brokerage + HSA + cash), Fidelity retirement
 *  savings only. */
export function checkpointBalance(
  source: CheckpointSource,
  y: Pick<MilestoneYear, "liquid" | "retirement">,
): number | null {
  return source === "moneyGuy" ? y.liquid : y.retirement;
}

/** Names the years a measure can't read (their retirement/brokerage split
 *  isn't known); null when it reads every year. */
export function unsplitYearsNote(
  years: readonly MilestoneYear[],
  measure: (y: MilestoneYear) => number | null,
): string | null {
  const missing = years.filter((y) => measure(y) === null).map((y) => y.year);
  return missing.length === 0
    ? null
    : `Retirement and brokerage aren't known for ${missing.join(", ")}: no account breakdown was recorded to split by.`;
}

/** The income multiple a checkpoint table expects at an age (linear between
 *  checkpoints, from 0× at CHECKPOINT_START_AGE; flat past the last). */
export function incomeMultipleTarget(
  checkpoints: readonly IncomeCheckpoint[],
  age: number,
): number {
  let previous: IncomeCheckpoint = { age: CHECKPOINT_START_AGE, multiple: 0 };
  for (const cp of checkpoints) {
    if (age <= cp.age) {
      if (age <= previous.age) return previous.multiple;
      const t = (age - previous.age) / (cp.age - previous.age);
      return previous.multiple + t * (cp.multiple - previous.multiple);
    }
    previous = cp;
  }
  return previous.multiple;
}

/** First history year that meets a test. Finalized years only unless
 *  `includeCurrent` (point-in-time balances can count the current year;
 *  yearly flows can't, since they're still accruing). */
export function firstReachedYear(
  years: readonly MilestoneYear[],
  test: (y: MilestoneYear) => boolean,
  includeCurrent = true,
): number | null {
  for (const y of years) {
    if (!includeCurrent && y.isCurrent) continue;
    if (test(y)) return y.year;
  }
  return null;
}

/** First history year a measure reads at least its target; a year it can't
 *  read (null) never counts as reached. */
export function firstYearAtLeast(
  years: readonly MilestoneYear[],
  measure: (y: MilestoneYear) => number | null,
  target: (year: number) => number,
): number | null {
  return firstReachedYear(years, (y) => {
    const value = measure(y);
    return value !== null && value >= target(y.year);
  });
}

/** First projected year from `fromYear` on that meets a test: this year's December is still ahead. */
export function firstProjectedYear<Y extends { year: number; age: number }>(
  years: readonly Y[],
  fromYear: number,
  test: (y: Y) => boolean,
): { year: number; age: number } | null {
  const hit = years.find((y) => y.year >= fromYear && test(y));
  return hit ? { year: hit.year, age: hit.age } : null;
}

/** Savings-rate targets are round numbers: a rate that rounds (to a whole
 *  percent) to the target meets it — 24.9% meets 25%. Every savings-rate
 *  threshold check goes through this, so the dashboard and Milestones agree. */
export function meetsRateTarget(rate: number, target: number): boolean {
  const percent = (r: number) => roundedPercentPoints(r, SAVINGS_RATE_DECIMALS);
  return percent(rate) >= percent(target);
}

/** Money Guy's 25%, as a round number. */
export function meetsMoneyGuyRate(rate: number): boolean {
  return meetsRateTarget(rate, MONEY_GUY_SAVINGS_RATE);
}

/** A target set in one year's dollars, in another year's dollars, at the
 *  plan's rate. */
export function inflateTarget(
  amount: number,
  fromYear: number,
  toYear: number,
  inflationRate: number,
): number {
  return amount * Math.pow(1 + inflationRate, toYear - fromYear);
}

/** First projected year whose December 31 balance is at least a target. One in today's dollars is
 *  put in that day's prices first, so both sides have the same. */
export function projectedYearAtTarget<Y extends { year: number; age: number }>(
  { years, prices }: { years: readonly Y[]; prices: PlanPrices },
  balance: (y: Y) => number,
  target: number,
  inTodaysDollars: boolean,
): { year: number; age: number } | null {
  const pricesOf = (year: number) =>
    inTodaysDollars ? pricesAt(prices, year, "end") : 1;
  return firstProjectedYear(
    years,
    prices.planStart.year,
    (y) => balance(y) >= target * pricesOf(y.year),
  );
}

/** The year the projection reaches the FI number, which is in today's dollars. */
export function projectedFiYear(
  projection: MilestoneProjection,
  fiTargetToday: number | null,
): { year: number; age: number } | null {
  if (fiTargetToday === null || fiTargetToday <= 0) return null;
  return projectedYearAtTarget(
    projection,
    (y) => y.liquid,
    fiTargetToday,
    true,
  );
}

export function definition(id: BuiltInMilestoneId): MilestoneDefinition {
  return MILESTONE_BY_ID[id];
}

/** A milestone's result: a built-in's by its id, a custom goal's by its definition. */
export function result(
  milestone: BuiltInMilestoneId | MilestoneDefinition,
  fields: Partial<MilestoneResult> &
    Pick<MilestoneResult, "status" | "headline">,
): MilestoneResult {
  return {
    ...(typeof milestone === "string" ? definition(milestone) : milestone),
    alert: false,
    value: null,
    target: null,
    progress: null,
    note: null,
    nextStep: null,
    reachedYear: null,
    expectedYear: null,
    expectedAge: null,
    achievements: [],
    impact: null,
    ...fields,
    short: fields.short ?? fields.headline,
  };
}

/** Whether the household has said nothing about its debts: none listed, paid off or not, and no
 *  figure typed for the rest. A typed 0 says there are none. */
export const noDebtsEntered = ({
  debts,
  otherDebt,
}: Pick<MilestoneInput, "debts" | "otherDebt">) =>
  debts?.length === 0 && !otherDebt?.manualEntered;

/** What every debt milestone says while `noDebtsEntered`. */
export const NO_DEBTS_ENTERED = {
  status: "unknown",
  headline: "No debts entered",
  nextStep:
    "List your debts on Liabilities. If you have none, type 0 for other debts on Net Worth",
  nextStepFocus: { topic: "debts" },
} as const;

/** A milestone that can't be judged and has nothing to say. One with progress lacks only its
 *  expected date, and a note is there to be read. */
export function hasNoData(
  r: Pick<MilestoneResult, "status" | "progress" | "note">,
) {
  return r.status === "unknown" && r.progress === null && r.note === null;
}

export function reachedNote(
  reachedYear: number,
  years: readonly MilestoneYear[],
  stillMet: boolean,
): string {
  const firstOnRecord = years[0]?.year === reachedYear;
  const when = firstOnRecord
    ? `By ${reachedYear} (first year on record)`
    : `Reached ${reachedYear}`;
  return stillMet ? when : `${when} · currently below`;
}

export function expectedNote(
  expected: { year: number; age: number } | null,
  input: MilestoneInput,
  estimate = false,
): string | null {
  if (!input.projection) return null;
  if (!expected) return "Not reached in the projection";
  const prefix = estimate ? "About" : "On pace for";
  return `${prefix} ${expected.year}`;
}

/**
 * A "reach this amount" milestone: reached when any year met it (and says so
 * if it has since dipped below), otherwise on track when the projection gets
 * there, behind when it doesn't.
 */
export function amountMilestone(
  id: BuiltInMilestoneId,
  input: MilestoneInput,
  opts: {
    current: number;
    target: number;
    history: (y: MilestoneYear) => number;
    projected: ((y: MilestoneProjectionYear) => number) | null;
    estimate?: boolean;
  },
): MilestoneResult {
  const { current, target } = opts;
  const reachedYear = firstReachedYear(
    input.years,
    (y) => opts.history(y) >= target,
  );
  const value: MilestoneValue = { kind: "currency", amount: current };
  const targetValue: MilestoneValue = { kind: "currency", amount: target };
  const headline = `${formatCurrency(current, 0)} of ${formatCurrency(target, 0)}`;
  if (reachedYear !== null) {
    return result(id, {
      status: "reached",
      value,
      target: targetValue,
      progress: 1,
      headline,
      reachedYear,
      note: reachedNote(reachedYear, input.years, current >= target),
      achievements: [
        {
          year: reachedYear,
          label: definition(id).title,
          isBelowNow: current < target,
        },
      ],
    });
  }
  const project = opts.projected;
  const expected =
    input.projection && project
      ? firstProjectedYear(
          input.projection.years,
          input.asOfYear,
          (y) => project(y) >= target,
        )
      : null;
  return result(id, {
    status:
      !input.projection || !project
        ? "unknown"
        : expected
          ? "onTrack"
          : "behind",
    value,
    target: targetValue,
    progress: Math.max(0, Math.min(1, safeDivide(current, target, 0))),
    headline,
    note: project ? expectedNote(expected, input, opts.estimate) : null,
    nextStep: `${formatCurrency(target - current, 0)} to go`,
    expectedYear: expected?.year ?? null,
    expectedAge: expected?.age ?? null,
  });
}

/** A year's growth on this much money, at the napkin rate. */
export const napkinGrowth = (invested: number) =>
  invested * MONEY_GUY_NAPKIN_RETURN;

/** The money whose year of growth, at the napkin rate, matches a year's figure. */
export const investedToMatch = (figure: number) =>
  safeDivide(figure, MONEY_GUY_NAPKIN_RETURN, 0);

/**
 * A "growth beats a year's figure" milestone: finalized years compare their recorded gain;
 * this year and later use the napkin rate, so this year is at most on pace until finalized.
 * Reached stays reached after a weaker year.
 */
export function growthMilestone(
  id: "investmentsSaveHarder" | "moneyWorksHarder",
  input: MilestoneInput,
  now: MilestoneYear,
  opts: {
    /** A finalized year's figure; null when not recorded. */
    past: (y: MilestoneYear) => number | null;
    /** This year's figure; null when unknown. */
    current: number | null;
    projected: (y: MilestoneProjectionYear) => number | null;
    /** What the headline calls the figure ("saved", "pay"). */
    label: string;
    /** The next step's ending. */
    matches: string;
  },
): MilestoneResult {
  const beats = (growth: number, figure: number | null) =>
    figure !== null && figure > 0 && growth >= figure;
  const judged = input.years.flatMap((y) => {
    const figure = opts.past(y);
    return !y.isCurrent && y.gain !== null && figure !== null && figure > 0
      ? [{ year: y.year, gain: y.gain, figure }]
      : [];
  });
  const reached = judged.find((y) => beats(y.gain, y.figure)) ?? null;
  const last = judged[judged.length - 1] ?? null;
  const isBelowNow = last !== null && !beats(last.gain, last.figure);
  const pace = napkinGrowth(now.liquid);
  const target =
    opts.current !== null && opts.current > 0 ? opts.current : null;
  const onPace = beats(pace, target);
  const expected =
    reached || onPace || !input.projection
      ? null
      : // This year is judged above, on its own pace.
        firstProjectedYear(input.projection.years, input.asOfYear + 1, (y) =>
          beats(napkinGrowth(y.liquid), opts.projected(y)),
        );
  // The latest finalized year when there is one (what happened), else
  // this year's pace.
  const shown: { growth: number; figure: number | null } = last
    ? { growth: last.gain, figure: last.figure }
    : { growth: pace, figure: target };
  return result(id, {
    status: reached
      ? "reached"
      : target === null
        ? "unknown"
        : onPace
          ? "onTrack"
          : !input.projection
            ? "unknown"
            : expected
              ? "onTrack"
              : "behind",
    value: { kind: "currency", amount: shown.growth },
    target:
      shown.figure !== null ? { kind: "currency", amount: shown.figure } : null,
    // With no figure this year, a past year's share isn't progress toward anything.
    progress:
      shown.figure !== null && (reached || target !== null)
        ? Math.max(0, Math.min(1, safeDivide(shown.growth, shown.figure, 0)))
        : null,
    headline:
      shown.figure !== null
        ? `${last ? `${last.year}: ` : ""}${formatCurrency(shown.growth, 0)} growth vs ${formatCurrency(shown.figure, 0)} ${opts.label}`
        : `${formatCurrency(shown.growth, 0)} growth a year`,
    reachedYear: reached?.year ?? null,
    note: reached
      ? reachedNote(reached.year, input.years, !isBelowNow)
      : onPace
        ? `On pace for ${input.asOfYear} · counts once it's finalized in Performance`
        : target === null && !expected
          ? null
          : expectedNote(expected, input),
    nextStep:
      !reached && !onPace && target !== null
        ? `At ${formatCurrency(investedToMatch(target), 0)} invested, ${opts.matches}`
        : null,
    expectedYear: onPace ? input.asOfYear : (expected?.year ?? null),
    expectedAge: onPace ? now.age : (expected?.age ?? null),
    achievements: reached
      ? [{ year: reached.year, label: definition(id).title, isBelowNow }]
      : [],
  });
}
