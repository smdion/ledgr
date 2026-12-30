import type { ReturnPerson } from "@/lib/config/filing-status";
import type { CalendarMonth } from "@/lib/pure/retirement/social-security-start";

export type CapRow = {
  id: number;
  personId: number | null; // null = a joint row with no single owner
  account?: number | null; // the tracked account it pays into: a joint one has one owner's limit
  accountType: string;
  hsaCoverageType: string | null;
  /** Employee money still to come this tax year, regular and bonus checks together: the whole
   *  year's when `moneyIn` is absent. */
  employeeAnnual: number;
  /** Employer money beside it (counts toward the limit when `matchCountsTowardLimit`). */
  employerAnnual: number;
  /** Pre-tax payroll money: off the person's W-2 box 1 pay, which bounds an IRA. */
  reducesCompensation: boolean;
  /** Money already in this year: counted first, cut only by a limit it passes alone. */
  moneyIn?: { employee: number; employer: number };
};

export type CapPerson = ReturnPerson & {
  birthYear: number;
  /** Taxable pay before pre-tax payroll money (the pass takes those rows off); null = unknown. */
  wages: number | null;
  /** The months an HSA covers (12-bit mask, bit 0 = January); absent = the whole year. */
  coveredMonths?: number;
  /** The first month of their Medicare (`capPeopleOf`): no HSA money from then on. Absent: none. */
  medicareStart?: CalendarMonth;
};

export type CapContext = {
  taxYear: number;
  filingStatus: string;
  /** Every IRS limit key for the year (base, catch-ups, coverage variants); a projected year's grown. */
  limits: Record<string, number>;
  people: readonly CapPerson[];
};
