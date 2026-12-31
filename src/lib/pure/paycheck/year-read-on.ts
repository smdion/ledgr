/** The day a tax year is read on: which jobs are held then, and which of its checks are paid. */
import { type PayCalendarDay, payCalendarDayOf } from "../../utils/date";

/** Today in this year. A later year is read on its first day, before any of its checks, and an
 *  earlier one on its last, with all of them paid. */
export function yearReadOn(today: PayCalendarDay, year: number) {
  const thisYear = today.getFullYear();
  if (year > thisYear)
    return {
      day: payCalendarDayOf(`${year}-01-01`),
      /** The year hasn't begun: none of its checks is paid, a January 1 one included. */
      isAhead: true,
      /** The year is over: on Dec 31 it isn't yet. */
      hasEnded: false,
      /** The next check shown is the first after this day. */
      nextCheckAfter: payCalendarDayOf(`${year - 1}-12-31`),
    };
  const hasEnded = year < thisYear;
  const day = hasEnded ? payCalendarDayOf(`${year}-12-31`) : today;
  return { day, isAhead: false, hasEnded, nextCheckAfter: today };
}

/** Whether `day`, such as a snapshot's, is the last of a year that is over `today`: nothing of that
 *  year is still to come. */
export const isEndedYearsLastDay = (day: string, today: string) =>
  day.endsWith("-12-31") && today > day;
