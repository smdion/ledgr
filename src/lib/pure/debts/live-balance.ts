/** A linked lender's balance: when a loan is owed at it, and from which day its schedule runs. */
import { calendarDateOf } from "../../utils/calendar-date";
import { utcDayOf } from "../../utils/date";
import { addMonths } from "./loan-dates";
import type { MortgageLoanInput } from "./mortgage.types";

/** The lender's balance, and the last day whose payments it already counts. */
export type LiveBalance = { balance: number; asOf: Date };

/** The lender's balance a loan is owed at on `asOfDate`: a running loan's (no `endDate`), asked
 *  about the present, from the balance's own date on. An earlier date is history, and a past
 *  year asked about today is too: undefined, the schedule's. */
export function liveBalanceOf(
  loan: MortgageLoanInput,
  asOfDate: Date,
  currentDate: Date,
  endDate: Date | undefined,
): LiveBalance | undefined {
  if (loan.apiBalance == null || endDate) return undefined;
  if (currentDate.getFullYear() > asOfDate.getFullYear()) return undefined;
  const read = loan.apiBalanceDate;
  if (read && calendarDateOf(asOfDate) < utcDayOf(read)) return undefined;
  // A payment due on the balance's own day is in it, so read the day when payments count.
  return {
    balance: loan.apiBalance,
    asOf: read ? addMonths(read, 0) : asOfDate,
  };
}
