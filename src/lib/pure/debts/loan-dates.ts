/** Loan dates: month steps on a schedule, the rules for when a loan is first owed and when it
 *  ended (an inactive one's end, an active one's payoff), and the note for a loan with no end. */
import type {
  AmortizationEntry,
  MortgageLoanInput,
  MortgageLoanResult,
} from "./mortgage.types";
import { payCalendarDay } from "../../utils/date";

/**
 * Adds N months to a date, clamping the day to the last day of the target month.
 * Uses UTC methods and normalises to noon UTC so that timezone differences between
 * server (UTC) and client (e.g. CST/UTC-6) never shift the displayed month.
 */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCHours(12, 0, 0, 0); // noon UTC avoids day-boundary timezone shifts
  const targetMonth = result.getUTCMonth() + months;
  result.setUTCMonth(targetMonth);
  // If the day overflowed into the next month (e.g. Feb 31 → Mar 3),
  // roll back to the last day of the intended month.
  if (result.getUTCMonth() !== ((targetMonth % 12) + 12) % 12) {
    result.setUTCDate(0); // moves to the last day of the previous month
  }
  return result;
}

/** The day a loan is first owed. No closing date is stored, so a purchase loan's is two months
 *  before its first payment, the longest a lender leaves between them (Fannie Mae Selling Guide
 *  C2-2-01): a September 20 closing pays first on November 1. One that refinances another
 *  (`old`) takes over the day `old` was paid off, else a month before its first payment. */
export function loanStartDate(
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
): Date {
  const old = loans.find((l) => l.id === loan.refinancedFromId);
  if (!old) return addMonths(loan.startDate, -2);
  return old.paidOffDate ?? addMonths(loan.startDate, -1);
}

/** Is a loan owed yet at `asOfDate`? One that took over on a typed payoff day starts as the old
 *  loan ends (`endReached`), so exactly one of the two is owed. */
export function startReached(
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
  asOfDate: Date,
): boolean {
  const old = loans.find((l) => l.id === loan.refinancedFromId);
  return old?.paidOffDate
    ? endReached(old, loans, asOfDate)
    : asOfDate >= loanStartDate(loan, loans);
}

/** When an inactive loan ended: its payoff date, else a month before its refinancing loan's
 *  first payment (interest is paid in arrears). Undefined when neither is known: no date says
 *  when it stopped, so the loan is left out of every balance. */
export function loanEndDate(
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
): Date | undefined {
  const successor = loans.find((l) => l.refinancedFromId === loan.id);
  return (
    loan.paidOffDate ??
    (successor ? addMonths(successor.startDate, -1) : undefined)
  );
}

/** When a loan ended, as of `asOfDate`: an inactive one at `loanEndDate`, an active one on its
 *  Paid Off Date once reached (the date the projection ends its payment). Else undefined. */
export function loanEndedOn(
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
  asOfDate: Date,
): Date | undefined {
  if (!loan.isActive) return loanEndDate(loan, loans);
  const end = loan.paidOffDate;
  return end && endReached(loan, loans, asOfDate) ? end : undefined;
}

/** Has a loan's end come by `asOfDate`? A Paid Off Date is a stored day, reached on the as-of's
 *  pay-calendar day. An inactive loan's refinance end is a schedule date (12:00 UTC), reached at
 *  the instant, as its successor's start is. An active loan ends only at its Paid Off Date. */
export function endReached(
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
  asOfDate: Date,
): boolean {
  if (loan.paidOffDate) return payCalendarDay(asOfDate) >= loan.paidOffDate;
  const end = loan.isActive ? undefined : loanEndDate(loan, loans);
  return end !== undefined && asOfDate >= end;
}

/** Is a loan owed at `asOfDate`: started, and not ended? */
export function isLoanOwedOn(
  loan: MortgageLoanInput,
  loans: readonly MortgageLoanInput[],
  asOfDate: Date,
): boolean {
  return (
    startReached(loan, loans, asOfDate) && !endReached(loan, loans, asOfDate)
  );
}

/** A schedule's rows paid before a loan's end: a payment due that day is part of the payoff. */
export function rowsBefore(
  schedule: AmortizationEntry[],
  end: Date | undefined,
): AmortizationEntry[] {
  return end ? schedule.filter((e) => e.date < end) : schedule;
}

/** An active loan that ended on `end`, its schedule cut there: it owes nothing, and
 *  `endedBalance`, the balance after its last row, is what the payoff paid. */
export function payoff(
  loan: MortgageLoanInput,
  result: MortgageLoanResult,
  end: Date,
): MortgageLoanResult {
  return {
    ...result,
    paidOffDate: end,
    endedBalance:
      result.amortizationSchedule.at(-1)?.balance ?? loan.originalBalance,
    currentBalance: 0,
    payoffPercent: 1,
  };
}

/** Is an active loan's result still owed: payments left and no Paid Off Date reached
 *  (`payoff` sets `paidOffDate` only then). Not for an inactive loan's result. */
export function isLoanOwed(loan: {
  remainingMonths: number;
  paidOffDate?: Date | string;
}): boolean {
  return loan.remainingMonths > 0 && !loan.paidOffDate;
}

/** A note naming each inactive loan that `loanEndDate` gives no end, as its balance is left out. */
export function leftOutLoanNotes(
  loans: readonly MortgageLoanInput[],
): string[] {
  return loans
    .filter((l) => !l.isActive && loanEndDate(l, loans) === undefined)
    .map(
      (l) =>
        `${l.name} is inactive with no payoff date and no loan refinancing it, so its balance is left out. Add its payoff date.`,
    );
}
