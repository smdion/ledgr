// Relocation decision tool types.
import type {
  RelocationNote,
  RelocationReason,
} from "@/lib/config/relocation-reasons";
import type { FiSpending } from "../net-worth/fi-target";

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

/** One scenario's spending and pay today, as the calculation reads them. */
export type RelocationScenarioInput = {
  /** Monthly spending: its typed amount, else its Budget Profile's column. */
  monthlyExpenses: number;
  /** Combined annual salary. */
  combinedSalary: number;
};

export type RelocationInput = {
  current: RelocationScenarioInput;
  relocation: RelocationScenarioInput;
  /** Large purchases tied to the relocation (home, car, etc.). */
  largePurchases: RelocationLargePurchase[];
  retirementAge: number;
  /** The Retirement Profile's FI rate, which sets the FI target (e.g. 0.04). */
  withdrawalRate: number;
  /** The spending the FI targets cover (each arm's spending in Today's Budget mode). */
  fiSpending: FiSpending;
};

/** One scenario's figures. */
export type RelocationScenarioResult = {
  annualExpenses: number;
  /** Left over after spending: (salary - annualExpenses) / salary. Not a savings rate. */
  leftOverRate: number;
  /** computeFiTarget's: null when Social Security covers the scenario, which counts as needing
   *  no portfolio in additionalNestEggNeeded. */
  fiTarget: number | null;
};

export type RelocationResult = {
  current: RelocationScenarioResult;
  relocation: RelocationScenarioResult;

  annualExpenseDelta: number;
  monthlyExpenseDelta: number;
  percentExpenseIncrease: number;
  leftOverRateDrop: number;
  additionalNestEggNeeded: number;

  /** Steady-state monthly cost added by large purchases (ongoing costs + loan payments for active loans). */
  steadyStateMonthlyFromPurchases: number;

  retirementAge: number;
  /** Why the analysis reads the comparison differently from what was typed; the UI words them. */
  reasons: RelocationReason[];
};

/** The analysis card's result: the calculation, and the notes the banner lists after the reasons. */
export type RelocationAnalysisResult = RelocationResult & {
  warnings: RelocationNote[];
};
