import type { PerfCategory } from "@/lib/config/display-labels";
import type { AccountCategory } from "@/lib/config/account-types";
import type {
  AccountOwnership,
  CountsAs,
  EmployerMatchType,
  HsaCoverageType,
  PayPeriod,
  PayWeek,
  TaxTreatment,
} from "@/lib/config/enum-values";
import type { WithdrawalStrategyType } from "@/lib/config/withdrawal-strategies";
import type { DebtKind } from "@/lib/config/enum-values";
import type { W4FilingStatus } from "@/lib/config/filing-status";
import type { DemoProfileSlug } from "./slugs";

/**
 * A demo persona's complete dataset: every table the app reads, internally
 * consistent. Cross-table references use names; the seeder resolves them to IDs.
 */

export type DemoProfile = {
  slug: DemoProfileSlug;
  name: string;
  description: string;
  /** The chooser card's stats. Income and portfolio size are derived from the
   *  seeded rows (demoKeyStats); the savings rate is stored because the server
   *  computes it from database rows (checked by demo-seed-stats.test.ts). */
  keyStats: {
    savingsRate: string;
  };

  people: {
    name: string;
    dateOfBirth: string;
    isPrimaryUser: boolean;
  }[];

  jobs: {
    personName: string;
    employerName: string;
    title: string | null;
    annualSalary: string;
    payPeriod: PayPeriod;
    payWeek: PayWeek;
    startDate: string;
    anchorPayDate: string | null;
    endDate: string | null;
    bonusPercent: string;
    bonusMonth: number | null;
    bonusDayOfMonth?: number | null;
    w4FilingStatus: W4FilingStatus;
  }[];

  budgetProfiles: {
    name: string;
    isActive: boolean;
    columnLabels: string[];
    columnMonths: number[] | null;
  }[];

  budgetItems: {
    profileName: string;
    category: string;
    subcategory: string;
    countsAs: CountsAs;
    isEssential: boolean;
    amounts: number[];
  }[];

  savingsGoals: {
    name: string;
    targetAmount: string | null;
    targetMonths: number | null;
    priority: number;
    isEmergencyFund: boolean;
    monthlyContribution: string;
    allocationPercent: string | null;
  }[];

  savingsMonthly: {
    goalName: string;
    monthDate: string;
    balance: string;
  }[];

  contributionAccounts: {
    personName: string;
    /** The job (by employerName) the account is deducted from: its pay
     *  sizes the contribution and its match. Required for any account with
     *  an employer match or a percent-of-salary contribution. */
    employerName?: string;
    accountType: AccountCategory;
    taxTreatment: TaxTreatment;
    contributionMethod: string;
    contributionValue: string;
    employerMatchType: EmployerMatchType;
    /** Dollars, or a whole percent; a percent match may give its rate
     *  instead, a fraction ("0.5" = 50%). */
    employerMatchValue?: string | null;
    employerMatchRate?: string | null;
    employerMaxMatchPct: string | null;
    /** accountLabel of the performance account to link to */
    performanceAccountLabel?: string;
    parentCategory?: PerfCategory;
    /** An HSA's coverage — what sizes its IRS limit. */
    hsaCoverageType?: HsaCoverageType;
  }[];

  portfolioSnapshots: {
    snapshotDate: string;
  }[];

  portfolioAccounts: {
    institution: string;
    accountType: AccountCategory;
    taxType: "preTax" | "taxFree" | "afterTax" | "hsa";
    amount: string;
    label: string | null;
    ownerPersonName: string | null;
    parentCategory?: PerfCategory;
    performanceAccountLabel?: string;
  }[];

  performanceAccounts: {
    institution: string;
    accountType: AccountCategory;
    /** The name this profile's other rows link to the account by. Not stored. */
    accountLabel: string;
    ownershipType: AccountOwnership;
    parentCategory: PerfCategory;
    label: string | null;
    isActive: boolean;
    /** Resolves to ownerPersonId FK */
    ownerPersonName?: string | null;
  }[];

  /** Money no account's record holds: a year with no accounts, or lifetime money from before the
   *  first one. */
  performanceHistory: {
    /** Perf-category key — must be one of the PERF_CATEGORY_* constants.
     *  TypeScript enforces this at compile time via the PerfCategory type. */
    category: PerfCategory;
    year: number;
    beginningBalance: string;
    totalContributions: string;
    yearlyGainLoss: string;
    endingBalance: string;
    /** A decimal fraction: "0.115" = 11.5%. */
    annualReturnPct: string | null;
    employerContributions: string;
    fees: string;
    lifetimeGains: string;
    lifetimeContributions: string;
    lifetimeMatch: string;
  }[];

  retirementSettings: {
    personName: string;
    retirementAge: number;
    endAge: number;
    annualInflation: string;
    salaryAnnualIncrease: string;
    /** The demo's Retirement Profile's FI rate. */
    fiRate: string;
    withdrawalStrategy: WithdrawalStrategyType;
    socialSecurityPia: string;
    ssStartAge: number;
  };

  /** Per-person retirement overrides (for multi-person households).
   *  Each entry creates a separate retirement_settings row.
   *  Fields not specified fall back to the primary retirementSettings. */
  perPersonRetirementSettings?: {
    personName: string;
    retirementAge?: number;
    endAge?: number;
    socialSecurityPia: string;
    ssStartAge: number;
  }[];

  /** Debts besides the mortgage (Liabilities ▸ Other debts). */
  debts: {
    name: string;
    kind: DebtKind;
    ownerPersonName: string | null;
    balance: string;
    balanceAsOf: string;
    interestRate: string | null;
    monthlyPayment: string | null;
    originalAmount: string | null;
  }[];

  mortgageLoans: {
    name: string;
    isActive: boolean;
    principalAndInterest: string;
    interestRate: string;
    termYears: number;
    originalLoanAmount: string;
    firstPaymentDate: string;
  }[];

  /** Null: the household rents. */
  home: { purchasePrice: string; estimatedValue: string | null } | null;

  accountPerformance: {
    year: number;
    institution: string;
    accountLabel: string;
    ownerPersonName: string | null;
    beginningBalance: string;
    totalContributions: string;
    yearlyGainLoss: string;
    endingBalance: string;
    employerContributions: string;
    fees: string;
    parentCategory: PerfCategory;
    /** Links to performanceAccounts.accountLabel for FK resolution */
    performanceAccountLabel?: string;
  }[];

  otherAssetItems: {
    name: string;
    year: number;
    value: string;
    note: string | null;
  }[];

  propertyTaxes: {
    year: number;
    assessedValue: string | null;
    taxAmount: string;
    note: string | null;
  }[];

  homeImprovements: {
    year: number;
    description: string;
    cost: string;
  }[];

  netWorthAnnual: {
    yearEndDate: string;
    grossIncome: string;
    combinedAgi: string;
    cash: string;
    houseValue: string;
    retirementTotal: string;
    portfolioTotal: string;
    mortgageBalance: string;
  }[];

  appSettings: {
    key: string;
    value: unknown;
  }[];
};
