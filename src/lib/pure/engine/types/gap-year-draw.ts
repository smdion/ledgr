// What a year before withdrawals start draws from the accounts for spending.

import type { DecumulationSlot } from "./routing";

export type GapYearDraw = {
  /** Spending the year's pay doesn't cover, after tax. */
  need: number;
  /** What came out of the accounts: the need plus the tax on it. */
  withdrawal: number;
  /** Tax and any penalty on the draw (not on the pay). */
  taxCost: number;
  /** The need the draw didn't fund, after its tax. */
  unmetNeed: number;
  /** What the year's figures were, for the row's explanation. */
  pay: number;
  ssIncome: number;
  contributions: number;
  /** The income tax the year's pay and Social Security owe, and the paychecks' payroll tax. */
  taxOnIncome: number;
  /** The paychecks' deductions besides tax and saving, less their other pay. */
  paycheckDeductions: number;
  spending: number;
  slots: DecumulationSlot[];
};
