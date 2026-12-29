/**
 * Loan payments in the budget. A payment is fixed in dollars until the loan is paid off, so it is
 * kept apart from the rest of the budget, which grows with prices. A typed budget has no lines:
 * its whole amount grows.
 */
import type { ExpenseEnding } from "./types/projection-result";

type Phase = "accumulation" | "decumulation";
type Endings = readonly ExpenseEnding[] | undefined;

/** The part of a phase's yearly budget that grows: all of it but its loan payments, the ones
 *  already paid off included. */
export function growingBudget(
  annual: number,
  endings: Endings,
  phase: Phase,
): number {
  return (endings ?? []).reduce((left, e) => left - e[phase], annual);
}

/** The loan payments still due in `year`, in that year's dollars. */
export function loanPaymentsDue(
  endings: Endings,
  phase: Phase,
  year: number,
): number {
  return (endings ?? []).reduce(
    (due, e) => (year < e.year ? due + e[phase] : due),
    0,
  );
}
