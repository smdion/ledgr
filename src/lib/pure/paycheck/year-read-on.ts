/** The day a tax year is read on: which jobs are held then, and which of its checks are paid. */
import { type PayCalendarDay, payCalendarDayOf } from "../../utils/date";

export type YearReadOn = ReturnType<typeof yearReadOn>;

/** Today in this year. A later year is read on its first day, before any of its checks, and an
 *  earlier one on its last, with all of them paid. */
export function yearReadOn(today: PayCalendarDay, year: number) {
  const thisYear = today.getFullYear();
  if (year > thisYear)
    return {
      day: payCalendarDayOf(`${year}-01-01`),
      /** The year hasn't begun: none of its checks is paid, a January 1 one included. */
      isAhead: true,
      /** The next check shown is the first after this day. */
      nextCheckAfter: payCalendarDayOf(`${year - 1}-12-31`),
    };
  const day = year === thisYear ? today : payCalendarDayOf(`${year}-12-31`);
  return { day, isAhead: false, nextCheckAfter: today };
}
