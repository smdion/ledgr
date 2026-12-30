/** A pay calendar counted from a payday (payCalendarFrom), with no January check paid early unless
 *  its year is given. */
import { payCalendarFrom } from "@/lib/pure/paycheck/pay-periods-in-year";

export const calendarFrom = (
  payday: string | Date,
  firstCheckEarlyYear: number | null = null,
) => payCalendarFrom(payday, { firstCheckEarlyYear });
