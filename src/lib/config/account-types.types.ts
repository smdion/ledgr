// ---------------------------------------------------------------------------
// Pure type definitions for account types
// ---------------------------------------------------------------------------

import type { PortfolioTaxType } from "./enum-values";

/** How an account type stores its balances. */
export type BalanceStructure =
  "roth_traditional" | "single_bucket" | "basis_tracking";

/** How withdrawals from this account type are taxed: as income (its Roth side aside), not at all
 *  (an HSA's, spent on medical costs), or as a sale, on the gain alone. */
type WithdrawalTaxType = "income" | "none" | "capital_gains";

/** Display grouping for paycheck/contribution views. */
export type DisplayGroup = "retirement" | "hsa" | "taxable";

/** What an account's employer money is: cash on top, or a discount on the shares' price. */
export type EmployerMoneyKind = "match" | "discount";

// ---------------------------------------------------------------------------
// IRS limit key mapping
// ---------------------------------------------------------------------------

/** Extra money allowed on top of the base limit at these ages (reached by Dec 31). */
export type CatchUp = {
  fromAge: number;
  /** The last age it applies at; null when it has no end. */
  toAge: number | null;
  key: string;
};

export type IrsLimitKeys = {
  base: string;
  /** Narrower ages after wider ones: the last entry an age fits is the one it gets, so the larger
   *  catch-up at 60 to 63 (SECURE 2.0) replaces the one from 50. */
  catchUps: readonly CatchUp[];
  coverageVariant?: string; // e.g. HSA family vs individual
  /** IRC 415(c) total-additions limit (employee + employer + after-tax) for
   *  employer plans — what's left is after-tax ("mega backdoor") room. */
  totalAdditions?: string;
  /** IRC 401(a)(17): the most of a year's pay the plan counts, so the
   *  employer match is figured on pay up to it. */
  compensationLimit?: string;
};

// ---------------------------------------------------------------------------
// Color set
// ---------------------------------------------------------------------------

type ColorSet = {
  bg: string;
  bgLight: string;
  border: string;
  text: string;
};

// ---------------------------------------------------------------------------
// Account type config shape
// ---------------------------------------------------------------------------

/** Which early-access rule an account type's withdrawals follow. */
export type EarlyAccessRule =
  "ira_59_half" | "employer_plan" | "hsa_non_medical" | "none";

export type AccountTypeConfig = {
  // --- Identity ---
  displayLabel: string;
  description: string;
  keywords: readonly string[]; // for budget keyword matching

  // --- Tax behavior ---
  supportsRothSplit: boolean;
  balanceStructure: BalanceStructure;
  withdrawalTaxType: WithdrawalTaxType;
  taxBucketKey: PortfolioTaxType; // maps to byTaxType routing key
  supportedTaxTreatments: readonly string[];
  /** IRS ordering of a Roth (taxFree) distribution: "basis_first" (Roth IRA: basis before growth)
   *  or "pro_rata" (designated Roth 401k/403b: prorated, IRS Notice 2009-68); null where the
   *  category has no Roth concept (hsa, brokerage). */
  rothOrderingRules: "basis_first" | "pro_rata" | null;
  /** The early-access rule a withdrawal follows: an IRA's 59½ and Roth
   *  ordering, an employer plan's 59½ or Rule of 55 (IRC §72(t)(2)(A)(v)),
   *  an HSA's age for non-medical use, or none. */
  earlyAccessRule: EarlyAccessRule;
  /** The penalty rate on an early non-medical withdrawal, in place of the
   *  10% early-withdrawal one (IRC 223(f)(4)); null where there is none. */
  nonMedicalPenaltyRate: number | null;
  /** Pre-tax in, tax-free growth and tax-free out for qualified expenses
   *  (IRC 223): the best treatment, so it's funded before any other
   *  tax-advantaged type. */
  tripleTaxAdvantaged: boolean;
  /** Its money is for qualified medical expenses (IRC 223(d)(2)): card spending
   *  through it is medical, and it keeps a cash buffer for those bills (by
   *  default the HDHP deductible). */
  paysMedicalExpenses: boolean;
  /** Roth contributions to it are income-limited: they phase out by MAGI
   *  (IRC 408A(c)(3)). */
  rothIncomeLimited: boolean;
  /** Pre-tax money put in outside payroll is deducted on the tax return, less as
   *  income rises for someone with a plan at work, or whose spouse has one
   *  (IRC 219(g)). */
  deductionIncomeLimited: boolean;
  /** The household picks any fund in it (no plan's fixed menu), so a cheaper
   *  fund can replace a costly one. */
  fundChoiceOpen: boolean;

  // --- IRS limits ---
  hasIrsLimit: boolean;
  irsLimitGroup: string | null; // shared limit group (401k/403b share)
  irsLimitKeys: IrsLimitKeys | null;
  matchCountsTowardLimit: boolean;
  /** Contributions can't exceed the person's taxable compensation (combined
   *  compensation for a spousal IRA, IRC 219(b)/(c)) — on top of the limit. */
  limitBoundedByCompensation: boolean;
  /** Whether this limit is per-household (counted once) vs per-person. */
  isHouseholdLimit: boolean;
  /** 5 when this account type is part of Money Guy's FOO step 5 (Roth IRA
   *  & HSA), else null. Step 6 (max out retirement) isn't a type property:
   *  it covers every account in the Retirement parent category. */
  fooStep: 5 | null;

  // --- Prior-year contributions ---
  /** Whether contributions can be designated for the prior tax year (IRS window: Jan 1 – ~Apr 15). */
  supportsPriorYearContrib: boolean;

  // --- Routing ---
  /** Where money with no other home lands: contributions past the IRS limits, required
   *  withdrawals not spent, lump sums. How its sales are taxed is `withdrawalTaxType`. */
  isOverflowTarget: boolean;
  /** Its Retirement money pays the tax on a Roth conversion. */
  paysConversionTax: boolean;
  fixedContribScalesWithSalary: boolean;
  defaultWithdrawalSplit: number;
  /** Position in the default withdrawal order (lowest drawn first). */
  decumulationRank: number;
  /** Whether contributions to this account type are deducted from the paycheck.
   *  true = employer-plan (401k, 403b, HSA) — deducted before take-home pay.
   *  false = individual account (IRA, brokerage) — paid from take-home pay. */
  isPayrollDeductible: boolean;
  /** Payroll-deducted contributions go through a §125 cafeteria plan, so aren't FICA wages
   *  (IRS Pub 15 / 15-B), up to the type's IRS limit after employer money. true for HSA. */
  payrollFicaExempt: boolean;

  // --- Classification ---
  /** The category a new account of this type takes. Null: the type doesn't say
   *  whether the money is for retirement, so creating one asks, with no default. */
  parentCategory: "Retirement" | "Portfolio" | null;
  displayGroup: DisplayGroup;

  // --- UI ---
  colors: ColorSet;
  /** Chart hex (Recharts/SVG): the standard and the lighter Roth shade. */
  chartHex: { standard: string; roth: string };
  subTypeOptions: readonly string[];
  /** The sub-type (one of subTypeOptions) that holds employer match money,
   *  when the plan tracks it as its own part. Used to place estimated new
   *  contributions when a feed reports only the account's total. */
  employerMatchSubType?: string;

  // Sub-types needing distinct display (e.g. ESPP under brokerage), keyed by lowercase
  // name. Not account categories: they roll up to the parent in the engine and don't
  // appear in getAllCategories().
  subTypeDisplay: Readonly<
    Record<
      string,
      {
        displayLabel: string;
        description: string;
        hasDiscountBar: boolean;
        employerMatchLabel: string;
        /** employer_contributions as real cash ("match") or a purchase-price discount ("discount",
         *  e.g. ESPP). Says what a typed percent is worth (computeEmployerMatch) and drives the
         *  cash-basis (gainLoss + employerContributions) annotations; hasDiscountBar only
         *  controls progress-bar rendering. */
        employerContribKind: EmployerMoneyKind;
        colors: ColorSet;
      }
    >
  >;
};

export type AccountBalance =
  | { structure: "roth_traditional"; traditional: number; roth: number }
  | { structure: "single_bucket"; balance: number }
  | { structure: "basis_tracking"; balance: number; basis: number };

// ---------------------------------------------------------------------------
// UI segment type
// ---------------------------------------------------------------------------

/** `C` is `AccountCategory`, declared with the config in `account-types.ts`. */
export type AccountSegment<C extends string> = {
  key: string;
  category: C;
  label: string;
  subKey: string | null; // 'trad', 'roth', null
};

/** An `account_type` as stored: a category this version may not know (a
 *  newer Ledgr's), so it is read through `isKnownCategory`, never cast. */
export type StoredAccountType = string;
