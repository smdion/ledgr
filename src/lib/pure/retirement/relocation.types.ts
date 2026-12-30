// Relocation decision tool types.

/** A year adjustment's Budget Profile and its column; column null when it names none. */
export type YearAdjustmentBudget = { profileId: number; column: number | null };

/** Year-specific expense adjustment for relocation analysis. */
export type RelocationYearAdjustment = {
  year: number;
  /** The typed monthly amount; read only when the adjustment names no Budget Profile. */
  monthlyExpenses: number;
  /** The Budget Profile and column the year spends, read server-side. */
  budget?: YearAdjustmentBudget;
  notes?: string;
};

/** A large one-time or financed purchase tied to the relocation scenario (home, car, furniture, etc.). */
export type RelocationLargePurchase = {
  name: string;
  purchasePrice: number;
  /** Down payment as decimal (0.20 = 20%). If absent or 1, purchase is all-cash. */
  downPaymentPercent?: number;
  /** Annual interest rate for financed portion (e.g. 0.065 = 6.5%). */
  loanRate?: number;
  /** Loan term in years (e.g. 30). */
  loanTermYears?: number;
  /** Ongoing monthly costs added to relocation expenses from purchase year onward (property tax, HOA, insurance, maintenance, etc.). */
  ongoingMonthlyCost?: number;
  /** Net proceeds from selling an existing asset (e.g. current home equity minus fees). Added to portfolio in purchase year. */
  saleProceeds?: number;
  /** Calendar year of purchase. */
  purchaseYear: number;
};
