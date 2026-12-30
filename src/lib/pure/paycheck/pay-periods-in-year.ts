/** A job's pay calendar: paydays so far this year, the next one, its label. */
import { MS_PER_DAY } from "../../constants";
import type { PayPeriod } from "../../config/enum-values";
import { payPeriodLabel } from "../../config/display-labels";
import {
  type PayCalendarDay,
  utcDayOf,
  utcPayCalendarDay,
  daysInMonth,
} from "../../utils/date";

/** Days between checks for a job paid by the week; one paid by the month has none. */
const WEEKLY_INTERVAL_DAYS: Readonly<Record<string, number>> = {
  weekly: 7,
  biweekly: 14,
};

/** A day of the month later than every month's end: `paydaysInYear` reads it as the last day. */
const LAST_DAY = 31;

/** What a job's paydays are counted from: one payday (`anchor`), and the year whose January 1
 *  check was paid the December before (null: none was). Built by `payCalendarOf`, or
 *  `payCalendarFrom` when the payday is in hand, so no count can leave the early check out. */
export type PayCalendar = { anchor: Date; firstCheckEarlyYear: number | null };

/** The year a job's January 1 check was paid early (jobs.firstCheckEarlyYear). */
export type FirstCheckEarly = Pick<PayCalendar, "firstCheckEarlyYear">;

/** The pay calendar counted from a payday in hand. */
export const payCalendarFrom = (
  payday: string | Date,
  { firstCheckEarlyYear }: FirstCheckEarly,
): PayCalendar => ({ anchor: new Date(payday), firstCheckEarlyYear });

/** A job's pay calendar, counted from `anchorPayday`. */
export const payCalendarOf = (
  job: Parameters<typeof anchorPayday>[0] & FirstCheckEarly,
): PayCalendar => payCalendarFrom(anchorPayday(job), job);

/**
 * The payday a job's calendar is counted from: its known payday. With none, a job paid by the
 * week counts from its start date, and one paid by the month from the 1st.
 */
function anchorPayday(job: {
  payPeriod: string | null | undefined;
  anchorPayDate?: string | Date | null | undefined;
  startDate: string | Date;
}): Date {
  if (job.anchorPayDate) return new Date(job.anchorPayDate);
  const start = new Date(job.startDate);
  if (job.payPeriod !== "semimonthly" && job.payPeriod !== "monthly")
    return start;
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
}

/**
 * The days of the month a job paid by the month pays on, from one known payday. A month's last
 * day stands for every month's. Twice a month: the 1st goes with the 15th, the 15th with the
 * 1st, the last day with the 15th, and any other day with the one 15 days from it.
 */
function monthPaydays(payPeriod: string, anchor: Date): number[] {
  const day = anchor.getUTCDate();
  const isLast =
    day === daysInMonth(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1);
  if (payPeriod === "monthly") return [isLast ? LAST_DAY : day];
  if (payPeriod !== "semimonthly") return [];
  if (isLast) return [15, LAST_DAY];
  if (day === 1 || day === 15) return [1, 15];
  return day < 15 ? [day, day + 15] : [day - 15, day];
}

/** The first payday of `year`, as a time, of a job paid every `step` milliseconds from `anchor`. */
function firstOfYear(anchor: Date, year: number, step: number): number {
  const toFirst = Math.ceil((Date.UTC(year, 0, 1) - anchor.getTime()) / step);
  return anchor.getTime() + toFirst * step;
}

/** Whether a job paid every `step` milliseconds has a payday on `year`'s January 1. */
const paysJanuary1 = (anchor: Date, year: number, step: number) =>
  firstOfYear(anchor, year, step) === Date.UTC(year, 0, 1);

/** Whether `year`'s January 1 check was paid on December 31 before it. A year picked for a calendar
 *  since changed, with no payday that day, says nothing. */
const paidEarly = (calendar: PayCalendar, year: number, step: number) =>
  calendar.firstCheckEarlyYear === year &&
  paysJanuary1(calendar.anchor, year, step);

/** Whether a job paid by the week has a payday on `year`'s January 1, the one an employer may pay
 *  the December before. False for one paid by the month, whose count never varies. */
export function hasJanuary1Payday(
  payPeriod: string,
  calendar: PayCalendar,
  year: number,
): boolean {
  const interval = WEEKLY_INTERVAL_DAYS[payPeriod];
  return (
    interval !== undefined &&
    paysJanuary1(calendar.anchor, year, interval * MS_PER_DAY)
  );
}

/** Every payday of `year` on a job's calendar, in order: walked from its anchor by the week, or on
 *  its days of the month, a day past a month's end being its last. */
export function paydaysInYear(
  payPeriod: string,
  calendar: PayCalendar,
  year: number,
): Date[] {
  const { anchor } = calendar;
  const interval = WEEKLY_INTERVAL_DAYS[payPeriod];
  if (interval === undefined) {
    const days = monthPaydays(payPeriod, anchor);
    return [...Array(12).keys()].flatMap((month) =>
      days.map((day) => {
        const paid = Math.min(day, daysInMonth(year, month + 1));
        return new Date(Date.UTC(year, month, paid));
      }),
    );
  }
  const step = interval * MS_PER_DAY;
  const december31 = Date.UTC(year, 11, 31);
  const paydays: Date[] = [];
  let payday = firstOfYear(anchor, year, step);
  if (paidEarly(calendar, year, step)) payday += step;
  for (; payday <= december31; payday += step) paydays.push(new Date(payday));
  if (paidEarly(calendar, year + 1, step)) paydays.push(new Date(december31));
  return paydays;
}

/**
 * This year's paydays before a job started (as of `asOfDate`'s year): 0
 * for a job started before Jan 1 or with no start date. Counted on the
 * job's own pay calendar, so a check on the start date is the job's first.
 */
export function periodsBeforeStart(
  asOfDate: PayCalendarDay,
  payPeriod: string,
  calendar: PayCalendar,
  startDate: string | Date | null | undefined,
): number {
  if (!startDate) return 0;
  const start = new Date(startDate);
  if (start.getUTCFullYear() !== asOfDate.getUTCFullYear()) return 0;
  // The start is a UTC day: the day before is its UTC day before.
  const dayBefore = utcPayCalendarDay(new Date(start.getTime() - MS_PER_DAY));
  if (dayBefore.getUTCFullYear() !== asOfDate.getUTCFullYear()) return 0;
  return countPeriodsElapsed(dayBefore, payPeriod, calendar);
}

/** Checks a job has paid so far this year: paydays so far less those
 *  before it started. What a year-to-date dollar figure multiplies by. */
export function checksPaidYtd(
  asOfDate: PayCalendarDay,
  payPeriod: string,
  calendar: PayCalendar,
  startDate: string | Date | null | undefined,
): number {
  return Math.max(
    0,
    countPeriodsElapsed(asOfDate, payPeriod, calendar) -
      periodsBeforeStart(asOfDate, payPeriod, calendar, startDate),
  );
}

/** Months of contributions so far this year for a monthly schedule (a month counts from the 15th). */
export function monthsElapsedYtd(asOfDate: PayCalendarDay): number {
  return asOfDate.getMonth() + (asOfDate.getDate() >= 15 ? 1 : 0);
}

/**
 * Months done this year for a monthly contribution. A month whose contribution has posted
 * (`latestContributionDay`, YYYY-MM-DD) counts as done even before the 15th.
 */
export function monthsDoneYtd(
  asOfDate: PayCalendarDay,
  latestContributionDay: string | null | undefined,
): number {
  const byDate = monthsElapsedYtd(asOfDate);
  if (!latestContributionDay) return byDate;
  const [y, m] = latestContributionDay.split("-").map(Number);
  return y === asOfDate.getFullYear() ? Math.max(byDate, m!) : byDate;
}

/**
 * The share of a year's planned amount one contribution brings, by how it's
 * made: one paycheck, one month, or none for a once-a-year amount (it
 * isn't spread over the year).
 */
export function contribStepFraction(
  method: string,
  periodsPerYear: number,
): number {
  switch (method) {
    case "fixed_monthly":
      return 1 / 12;
    case "fixed_annual":
      return 0;
    default:
      return periodsPerYear > 0 ? 1 / periodsPerYear : 0;
  }
}

/**
 * The share of this year's planned amount still to come, by how the
 * contribution is made: per paycheck by its checks left, monthly by months left
 * through `lastMonth` (both rowYearLeft's). A once-a-year amount has no
 * schedule to count: what it still has to bring is yearlyAmountsLeft.
 */
export function contribRemainingFraction(
  method: string,
  p: { checksLeft: number; monthsElapsed: number; lastMonth: number },
): number {
  switch (method) {
    case "fixed_monthly":
      return Math.max(0, p.lastMonth - p.monthsElapsed) / 12;
    case "fixed_annual":
      return 0;
    default:
      return p.checksLeft;
  }
}

/** The paydays of `asOfDate`'s year through that day. A Simulation counts a year's checks in every
 *  working year of every trial, so a job paid by the week is counted without listing its paydays. */
export function countPeriodsElapsed(
  asOfDate: PayCalendarDay,
  payPeriod: string,
  calendar: PayCalendar,
): number {
  const year = asOfDate.getUTCFullYear();
  const interval = WEEKLY_INTERVAL_DAYS[payPeriod];
  if (interval !== undefined)
    return weeklyPaydaysThrough(calendar, year, interval, asOfDate.getTime());
  return paydaysInYear(payPeriod, calendar, year).filter(
    (payday) => payday <= asOfDate,
  ).length;
}

/** How many of `year`'s paydays of a job paid every `interval` days fall at or before `time`, a
 *  time in `year`: paydaysInYear's, counted. */
function weeklyPaydaysThrough(
  calendar: PayCalendar,
  year: number,
  interval: number,
  time: number,
): number {
  const step = interval * MS_PER_DAY;
  const first = firstOfYear(calendar.anchor, year, step);
  const count = Math.max(0, Math.floor((time - first) / step) + 1);
  if (calendar.firstCheckEarlyYear === null) return count;
  const paidBefore = paidEarly(calendar, year, step) ? 1 : 0;
  const paidAhead =
    paidEarly(calendar, year + 1, step) && time >= Date.UTC(year, 11, 31);
  return count - paidBefore + (paidAhead ? 1 : 0);
}

/** The paydays in the whole of `year` of a job paid by the week (`paydaysInYear`'s count), or
 *  null for one paid by the month. Counted, not listed, and without a `Date`: a Simulation asks
 *  it in every working year of every trial. */
export function weeklyPaydaysInYear(
  payPeriod: string,
  calendar: PayCalendar,
  year: number,
): number | null {
  const interval = WEEKLY_INTERVAL_DAYS[payPeriod];
  return interval === undefined
    ? null
    : weeklyPaydaysThrough(calendar, year, interval, Date.UTC(year, 11, 31));
}

/** The first payday after `asOfDate` (YYYY-MM-DD). */
export function findNextPayDate(
  asOfDate: PayCalendarDay,
  payPeriod: PayPeriod,
  calendar: PayCalendar,
): string {
  const year = asOfDate.getUTCFullYear();
  const next = [year, year + 1]
    .flatMap((y) => paydaysInYear(payPeriod, calendar, y))
    .find((payday) => payday > asOfDate);
  return utcDayOf(next!);
}

/** "1st", "22nd", "last day": a day of the month a job pays on. */
function monthDayLabel(day: number): string {
  if (day === LAST_DAY) return "last day";
  const isTeen = day > 10 && day < 20;
  const suffix = isTeen ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${suffix}`;
}

/** Builds a human-readable pay frequency label: the days of the month, or the payday weeks. */
export function buildPayFrequencyLabel(
  payPeriod: PayPeriod,
  payWeek: "even" | "odd" | "na",
  { anchor }: PayCalendar,
): string {
  const base = payPeriodLabel(payPeriod);
  const days = monthPaydays(payPeriod, anchor).map(monthDayLabel);
  if (days.length > 0) return `${base} (${days.join(" & ")})`;
  if (payPeriod === "biweekly" && payWeek !== "na") {
    return `${base} (${payWeek === "even" ? "Even" : "Odd"} Weeks)`;
  }
  return base;
}
