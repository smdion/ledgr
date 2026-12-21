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

/** Year-specific contribution rate override for relocation analysis. */
export type RelocationContributionOverride = {
  year: number;
  /** Contribution rate as decimal (e.g. 0.25 = 25% of salary). Applies from this year onward until the next override. */
  rate: number;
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

/** One scenario's spending and saving today, as the calculation reads them. */
export type RelocationScenarioInput = {
  /** Monthly spending: its typed amount, else its Budget Profile's column. */
  monthlyExpenses: number;
  /** Total annual employee contributions. */
  annualContributions: number;
  /** Total annual employer match. */
  employerContributions: number;
  /** Combined annual salary. */
  combinedSalary: number;
};

export type RelocationInput = {
  current: RelocationScenarioInput;
  relocation: RelocationScenarioInput;
  /** Year-specific overrides to relocation expenses (phase-in, cost cuts, etc.). */
  yearAdjustments: RelocationYearAdjustment[];
  /** Year-specific contribution rate overrides (% of salary). Each applies from that year onward until the next override. */
  contributionOverrides: RelocationContributionOverride[];
  /** Large purchases tied to the relocation (home, car, etc.). */
  largePurchases: RelocationLargePurchase[];
  /** Current age of primary person. */
  currentAge: number;
  retirementAge: number;
  /** Current total portfolio value. */
  currentPortfolio: number;

  /** Salary growth rate, the same in both scenarios. */
  salaryGrowthRate: number;

  /** The Retirement Profile's FI rate, which sets the FI target (e.g. 0.04). */
  withdrawalRate: number;
  inflationRate: number;
  /** Average nominal return rate from now to retirement, from the return-rate table. */
  nominalReturnRate: number;
  asOfDate: Date;
  /** The spending the FI targets cover (each arm's spending in Today's Budget mode). */
  fiSpending: FiSpending;
};

export type RelocationYearProjection = {
  year: number;
  age: number;
  /** Portfolio balance under current budget. */
  currentBalance: number;
  /** Portfolio balance under relocation budget. */
  relocationBalance: number;
  /** Gap: relocation - current (negative = behind). */
  delta: number;
  /** Annual expenses used in relocation scenario this year. */
  relocationExpenses: number;
  /** Annual contribution used in current scenario this year. */
  currentContribution: number;
  /** Annual contribution used in relocation scenario this year. */
  relocationContribution: number;
  /** Whether this year has an expense adjustment. */
  hasAdjustment: boolean;
  /** Whether this year has a contribution override. */
  hasContributionOverride: boolean;
  /** Net portfolio impact from large purchases this year (negative = withdrawal, positive = sale proceeds). */
  largePurchaseImpact: number;
  /** Total monthly loan + ongoing payments from large purchases active this year. */
  monthlyPaymentFromPurchases: number;
};

/** One scenario's figures. */
export type RelocationScenarioResult = {
  annualExpenses: number;
  /** Left over after spending: (salary - annualExpenses) / salary. Not a savings rate. */
  leftOverRate: number;
  /** computeFiTarget's: null when Social Security covers the scenario, which counts as needing
   *  no portfolio in additionalNestEggNeeded. */
  fiTarget: number | null;
  /** Age when the portfolio crosses the FI target during accumulation. */
  fiAge: number | null;
  /** Calendar year FI is reached — use this to derive display age. */
  fiYear: number | null;
};

export type RelocationResult = {
  current: RelocationScenarioResult;
  relocation: RelocationScenarioResult;

  annualExpenseDelta: number;
  monthlyExpenseDelta: number;
  percentExpenseIncrease: number;
  leftOverRateDrop: number;
  additionalNestEggNeeded: number;
  fiAgeDelay: number | null;

  /** Recommended minimum portfolio before relocating. */
  recommendedPortfolioToRelocate: number;
  /** Earliest age where relocating still reaches relocation FI target by retirement. */
  earliestRelocateAge: number | null;
  /** Calendar year corresponding to earliestRelocateAge — use to derive display age. */
  earliestRelocateYear: number | null;

  /** Total one-time portfolio hit from all large purchases (cash outlays minus sale proceeds). */
  totalLargePurchasePortfolioHit: number;
  /** Steady-state monthly cost added by large purchases (ongoing costs + loan payments for active loans). */
  steadyStateMonthlyFromPurchases: number;

  retirementAge: number;
  projectionByYear: RelocationYearProjection[];
  /** Why the analysis reads the comparison differently from what was typed; the UI words them. */
  reasons: RelocationReason[];
};

/** The analysis card's result: the calculation, and the notes the banner lists after the reasons. */
export type RelocationAnalysisResult = RelocationResult & {
  warnings: RelocationNote[];
};
