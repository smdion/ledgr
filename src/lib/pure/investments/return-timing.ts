/** What a year's return is when each amount counts from the day it moved
 *  (Modified Dietz), and when that is worth saying (DESIGN § Return %). Pure. */
import type { ReturnTiming } from "@/lib/config/display-labels/performance-tips";
import { HALF_CENT, MS_PER_DAY } from "@/lib/constants";
import { safeDivide } from "@/lib/utils/math";
import {
  returnCapital,
  returnCapitalState,
  type YearFlows,
} from "./return-capital";

/** The days a year's return covers, from January 1 through `end`. */
export type ReturnPeriod = {
  year: number;
  end: string;
  /** The year in progress: `end` is the last Performance update's day. */
  soFar: boolean;
};

/** The smallest change in a return that earns a line: 1 percentage point. */
const TIMING_MIN_CHANGE = 0.01;
/** A stored return this far from the formula's reads as another figure once
 *  rounded to a tenth of a percent. */
const STORED_RETURN_GAP = 0.0005;
/** Float slack, so a change of exactly the minimum counts. */
const FLOAT_SLACK = 1e-9;

/** Whether `year` is in progress: not closed, and the page's `currentYear` (null until a year
 *  is closed) or not over by `today`. */
export const yearInProgress = (
  year: number,
  {
    closed,
    currentYear,
    today,
  }: { closed: ReadonlySet<number>; currentYear: number | null; today: string },
): boolean =>
  !closed.has(year) && (year === currentYear || `${year}-12-31` >= today);

/** The period `year`'s return covers; null for a year in progress before any
 *  Performance update in it. `updatedOn` is the last update's day. */
export function returnPeriod(
  year: number,
  inProgress: boolean,
  updatedOn: string | null,
): ReturnPeriod | null {
  const yearEnd = `${year}-12-31`;
  if (!inProgress) return { year, end: yearEnd, soFar: false };
  if (updatedOn === null || updatedOn < `${year}-01-01`) return null;
  return { year, end: updatedOn < yearEnd ? updatedOn : yearEnd, soFar: true };
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY;

/** The average invested money an amount adds past the half today's return
 *  gives it: its share is the part of the period left after its day. */
export function shiftOf(
  amount: number,
  day: string,
  period: ReturnPeriod,
): number {
  const end = dayNumber(period.end);
  const days = end - dayNumber(`${period.year - 1}-12-31`);
  return amount * ((end - dayNumber(day)) / days - 0.5);
}

/** Money moved in or out; a fee alone doesn't count. */
const moneyMoved = (row: YearFlows): boolean =>
  [row.totalContributions, row.distributions, row.rollovers].some(
    (v) => Math.abs(v) >= HALF_CENT,
  );

/** Several accounts' shifts added; null when one of them isn't known. */
export function addShifts(shifts: readonly (number | null)[]): number | null {
  let total = 0;
  for (const s of shifts) {
    if (s === null) return null;
    total += s;
  }
  return total;
}

/**
 * The timing line under a row's return, or null for none: no money moved, no
 * average invested money above zero, a stored return that isn't the formula's,
 * or a change under 1 point. `shift` is null when the dates aren't known.
 */
export function returnTiming(
  row: YearFlows & { yearlyGainLoss: number; annualReturnPct: number | null },
  shift: number | null,
  period: ReturnPeriod | null,
): ReturnTiming | null {
  const shown = row.annualReturnPct;
  if (period === null || shown === null || !moneyMoved(row)) return null;
  if (returnCapitalState(row) !== "measured") return null;
  const capital = returnCapital(row);
  if (Math.abs(shown - row.yearlyGainLoss / capital) >= STORED_RETURN_GAP)
    return null;

  const withShift = (s: number) =>
    safeDivide(row.yearlyGainLoss, Math.max(0, capital + s), null);
  const counts = (r: number | null): r is number =>
    r !== null && Math.abs(r - shown) >= TIMING_MIN_CHANGE - FLOAT_SLACK;
  const through = period.soFar ? period.end : null;

  if (shift !== null) {
    const byDate = withShift(shift);
    return counts(byDate) ? { kind: "matters", byDate, through } : null;
  }
  const net = row.totalContributions + row.rollovers - row.distributions;
  const allOn = (day: string) => withShift(shiftOf(net, day, period));
  const firstDay = allOn(`${period.year}-01-01`);
  const lastDay = allOn(period.end);
  return counts(firstDay) || counts(lastDay)
    ? { kind: "unknown", firstDay, lastDay, through }
    : null;
}
