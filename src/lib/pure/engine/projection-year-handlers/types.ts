/**
 * Shared types for the projection year-handler functions.
 */
import type { InflationPath } from "../inflation-path";
import type {
  ProjectionInput,
  ProjectionResult,
  EngineYearProjection,
  EngineDecumulationYear,
} from "../types/projection-result";
import type { AccountCategory } from "../../../config/account-types";
import type {
  TaxBuckets,
  AccountBalances,
  EnginePart,
} from "../../accounts/account-balances.types";
import type {
  ContributionSpec,
  ProfileSwitch,
} from "../types/contribution-spec";
import type {
  AccumulationDefaults,
  AccumulationOverride,
} from "../types/accumulation";
import type {
  DecumulationOverride,
  ResolvedDecumulationConfig,
} from "../types/decumulation";
import type { SpendingCrossYearState } from "../types/spending-strategy";
import type { SpendingSourceFacts } from "../types/year-account-view";
import type { WithdrawalStrategyType } from "@/lib/config/withdrawal-strategies";
import type { makeIndKey } from "../individual-accounts/ledger";
import type { SpecParts } from "../individual-accounts/spec-accounts";
import type { RothBasisState } from "@/lib/pure/accounts/roth-basis-tracking";
import type { NonRetirementExclusion } from "@/lib/pure/accounts/eligibility";
import type { BrokerageBasis } from "../brokerage-basis";
import type { LumpSumsByYear, LumpSumTargets } from "../lump-sum-targets";
import type { YearIncome } from "@/lib/pure/tax/year-income";
import type { computeWithdrawalEligibility } from "@/lib/pure/accounts/eligibility";
import type {
  growIrmaaBrackets,
  growLtcgBrackets,
  growWithholdingBrackets,
} from "../bracket-growth";
import type { socialSecurityForYear } from "../social-security-income";
import type { IncomeBeside } from "../draw-cost";
import type { PlanJob } from "@/lib/pure/household/job-pay";
import type { JobsPay, PayTrack } from "../types/year-pay";

// ---------------------------------------------------------------------------
// Local type used by brokerage goals (defined locally in projection.ts)
// ---------------------------------------------------------------------------

export type BrokerageGoal = {
  id: number;
  name: string;
  targetAmount: number;
  targetYear: number;
  priority: number;
};

// ---------------------------------------------------------------------------
// Structured types
// ---------------------------------------------------------------------------

/** A year with pay, and that pay over the base year's (last-paid-year.ts). */
export type LastPaidYear = { year: number; growth: number };

export type ProjectionLoopState = {
  // Balance tracking
  balances: TaxBuckets;
  accountBalance: AccountBalances;
  /** Retirement money as the run opens; no year changes it (the result's own field). */
  openingRetirementBalance: number;
  priorYearEndTradBalance: number;
  /** Each owned Traditional part's prior year-end balance, by part key:
   *  the per-owner RMD base (`yearEndTradByPart`). */
  priorYearEndTradByPart: Map<string, number>;

  // Salary/expense tracking
  /** Each job's yearly pay and each salary change, raises included, held or not this year. */
  pay: PayTrack;
  /** This year's spending, and the strategy-blind budget line (the raise's or inflation's growth,
   *  overrides) that "vs budget" needs, since a strategy sets its own spending. Each is its
   *  `growing` part plus the year's flat loan payments (expense-endings.ts). */
  projectedExpenses: number;
  budgetOnlyExpenses: number;
  /** What next year grows from: both amounts without their loan payments. */
  growing: { spending: number; budget: number };
  /** This year's amount as the gross portfolio withdrawal (Social Security
   *  on top) — set when the strategy sized it that way and the household's
   *  `ssInAmount` switch is off; null = the amount is spending. */
  portfolioWithdrawal: number | null;
  /** Each person's last paid year so far, and the household's (null). */
  lastPaidYears: Map<number | null, LastPaidYear>;

  // Individual account tracking
  indBalance: Map<string, number>;
  /** Tracked Roth basis per taxFree-bucket account (see
   *  `@/lib/pure/accounts/roth-basis-tracking`). Present only for accounts
   *  where `isTaxFreeBucket(ia.taxType)`; absent for everything else. */
  indBasis: Map<string, RothBasisState>;
  /** Brokerage cost basis per basis-tracking account (brokerage-basis.ts). */
  brokBasis: BrokerageBasis;
  /** Each spec's account parts, by spec key (`SpecParts`). */
  specToAccount: Map<string, SpecParts>;
  accountsWithSpecs: Set<string>;

  // Contribution/profile tracking (mutable due to profile switches)
  contributionSpecs: ContributionSpec[] | undefined;
  activeEmployerMatchRateByCategory: Record<AccountCategory, number>;
  activeBaseYearContributions: Record<AccountCategory, number> | undefined;
  activeBaseYearEmployerMatch: Record<AccountCategory, number> | undefined;
  accumulationDefaults: AccumulationDefaults;

  // Spending strategy
  spendingState: SpendingCrossYearState;

  /** Each recorded year's whole tax year, by year (`recordTaxYear`): the next year's senior
   *  deduction and IRMAA's lookback (`irmaa-lookback.ts`) read it. */
  taxYears: Map<number, YearIncome>;
  /** The senior deduction of the first year that records one, on its own MAGI (`runOpeningYears`). */
  openingSeniorDeduction: number;
  /** The no-owner Traditional account warning is said once a projection. */
  rmdNoOwnerWarned: boolean;

  // Phase tracking
  /** The year retirement spending was seeded (`seedRetirementSpending`): the first decumulation
   *  year, the retirement year or year 0 for a retired start. Null while the plan works. */
  retirementSpendingSeedYear: number | null;
  /** The first decumulation year's stated need in that year's dollars, set
   *  once with the decumulation budget; null until the plan retires. The result's
   *  `firstDecumulationYearStatedNeed`. */
  firstDecumulationYearStatedNeed: number | null;

  // Milestone tracking
  firstOverflowYear: number | null;
  firstOverflowAge: number | null;
  firstOverflowAmount: number | null;
  retirementDepletionYear: number | null;
  retirementDepletionAge: number | null;

  // Depletion tracking: a part counts as emptied only once it has held money.
  accountDepletions: ProjectionResult["accountDepletions"];
  partsHeld: Set<string>;
  depletionTracked: Set<string>;

  // Output accumulator
  projectionByYear: EngineYearProjection[];
};

export type ProjectionContext = {
  // Input references
  input: ProjectionInput;
  /** Each lump sum's target, resolved once for the run (lump-sum-targets.ts). */
  lumpSumTargets: LumpSumTargets;
  /** Each year's lump sums from both phases' lists (lump-sum-targets.ts). */
  lumpSumsByYear: LumpSumsByYear;

  // Validated rates
  /** Null: pay follows `inflation`. */
  salaryGrowthRate: number | null;
  /** The plan's rate, for what must not follow a trial's realized path:
   *  forecasts. Everything else reads `inflation`. */
  planInflationRate: number;
  validatedPostRetirementRaise: number | undefined;
  inflation: InflationPath;

  // Pre-built maps
  salaryOverrideMap: Map<number, number>;
  perPersonSalaryOverrides: Map<number, Map<number, number>>;
  budgetOverrideMap: Map<number, number>;
  returnRateMap: Map<number, number>;
  brokerageGoalsByYear: Map<number, BrokerageGoal[]>;
  sortedAccOverrides: AccumulationOverride[];
  sortedDecumulationOverrides: DecumulationOverride[];
  sortedProfileSwitches: ProfileSwitch[];

  // Individual account setup
  /** Some part belongs to a real account (`hasRealAccount`). Reads that need
   *  an owner or an entered account (QCDs, per-owner RMDs, eligibility, rows). */
  holdsRealAccount: boolean;
  indAccounts: EnginePart[];
  indKey: ReturnType<typeof makeIndKey>;
  indParentCat: Map<string, string>;
  /** A person's name, for a warning: their Social Security entry's, else an account's owner's. */
  personNameOf: (personId: number) => string | undefined;
  hasPerPersonSalary: boolean;
  /** The household's jobs, each paid in the months between its dates (`planJobsOf`). */
  jobs: readonly PlanJob[];

  // Spending strategy config
  activeStrategy: WithdrawalStrategyType;
  activeStrategyParams: Record<string, number | boolean>;

  // Engine config
  firstYearFraction: number;
  rmdStartAge: number | null;
  /** Each of `people`: RMD start age, birth year and stored spouse (their Social Security entry's). */
  rmdStartAgeByPerson: Map<
    number,
    { startAge: number; birthYear: number; spousePersonId?: number }
  >;
  /** Whose RMD an account with no owner counts toward (rmdOwnerOf): the
   *  household's primary person. */
  primaryPersonId: number | null;
  /** The run's rows: the as-of year through `projectionEndYear`, both run. */
  yearsToProject: number;

  // Constants
  ACCOUNT_CATEGORIES: AccountCategory[];
  OVERFLOW_CATEGORY: AccountCategory;
  TAX_ADVANTAGED: Set<AccountCategory>;
};

/** A year's phase. A decumulation year carries its Portfolio-parented balances, computed once
 *  in pre-year setup (`yearPhase`) and read by every step that decides what's available. */
export type YearPhase =
  | { isAccumulation: true; nonRetirement: undefined }
  | { isAccumulation: false; nonRetirement: NonRetirementExclusion };

export type PreYearSetup = YearPhase & {
  age: number;
  year: number;
  returnRate: number;
  strategyAction: string | null;
  /** The strategy sized the year's amount from the balance, Social Security on top or not. */
  amountFromBalance: boolean;
  /** Where the year's spending comes from (`spendingSourceOf`). */
  source: SpendingSourceFacts;
  /** The year's share the plan spends, its retired months in the plan (`yearSpendingShare`). */
  spendingShare: number;
  /** The year's share in the plan, what it grows for (`yearPlanShare`): a retired year 0 its
   *  months left, else 1. */
  planShare: number;
  /** A retirement year's work months, its months in the plan not retired (`yearShares`); else 0. */
  workShare: number;
  /** Each earner's work months (personId → months) in a split retirement year; else absent. */
  workMonths?: Readonly<Record<number, number>>;
  /** Start-of-year retirement-spendable balance (all accounts less `nonRetirement`); strategies
   *  size from it before a split year's work-month credits re-scope it (`creditWorkMonths`).
   *  Equals `totalBalance` in accumulation. */
  retirementBalance: number;
  /** Start-of-year balance of every account, Portfolio included: the tax gross-up's cap. Routing
   *  then excludes Portfolio money and records the unmet part (`nonRetirementShortfall`). */
  totalBalance: number;
  /** The year's pay from the jobs held in it (`payInYear`), the base of its contribution, tax and
   *  cashflow math. In year 0 and a split retirement year, a yearly rate over its months. */
  effectiveSalary: number;
  /** Per-person equivalent of effectiveSalary, only populated when
   *  hasPerPersonSalary is true. */
  effectiveSalaryByPerson: Map<number, number>;
  /** The same jobs' pay today: what the year's pay has grown from. */
  jobsPay: JobsPay;
  /** This year's contribution specs when someone isn't at work this year:
   *  theirs zeroed, in spec order. Undefined = state.contributionSpecs as
   *  they are. */
  yearSpecs?: ContributionSpec[];
  /** Someone isn't at work this year and has stopped (`someoneStopped`), so
   *  pay may not cover the budget. */
  gapYear: boolean;
  /** Nobody saves this year: nobody's at work, or the household chose to
   *  stop in gap years. */
  savingStopped: boolean;
};

export type DecumulationSetup = Extract<
  PreYearSetup,
  { isAccumulation: false }
>;

/** The year's tax tables, each grown to the year (year-tax-tables.ts). */
export type YearTaxTables = {
  grownTaxBrackets: ReturnType<typeof growWithholdingBrackets> | undefined;
  grownStandardDeduction: number | undefined;
  grownLtcgBrackets: ReturnType<typeof growLtcgBrackets>;
  grownIrmaaBracketsForCheck: ReturnType<typeof growIrmaaBrackets>;
  grownIrmaaBracketsForCap: ReturnType<typeof growIrmaaBrackets>;
  fplGrowthFactor: number;
};

/** A decumulation year's facts, settled before its first draw: each stage
 *  from the need on reads them here, by name. */
export type DecumulationYear = {
  year: number;
  age: number;
  setup: DecumulationSetup;
  config: EngineDecumulationYear["config"];
  eligibility: ReturnType<typeof computeWithdrawalEligibility> | undefined;
  taxRates: ProjectionInput["decumulationDefaults"]["distributionTaxRates"];
  tables: YearTaxTables;
  ssIncome: number;
  retirementBasisRatio: number | undefined;
  ssIncomeByPerson: ReturnType<
    typeof socialSecurityForYear
  >["ssIncomeByPerson"];
  /** Traditional's share of the retirement balance after the QCD (the row's). */
  estTraditionalPortion: number;
  /** Last year-end's Traditional balance, read before the close resets it. */
  priorYearEndTradBalance: number;
};

/** What a year's draw reads, sized, routed and followed to each account: a
 *  retirement year's facts, or a gap year's. Its settings, never its lump
 *  sums: the settlement credits those. */
export type DrawYear = Pick<
  DecumulationYear,
  | "year"
  | "age"
  | "eligibility"
  | "taxRates"
  | "tables"
  | "ssIncome"
  | "retirementBasisRatio"
> & {
  config: ResolvedDecumulationConfig;
  setup: Pick<DecumulationSetup, "age" | "nonRetirement" | "totalBalance">;
};

/** What the year's routing reads of its sized draw. */
export type DrawNeed = {
  targetWithdrawal: number;
  taxEstimate: { taxableSS: number };
  pay: IncomeBeside;
};
