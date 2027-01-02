/** Thresholds of the financial rules and milestones judged by `evaluateMilestones()`, each here
 *  once, and the MilestoneDefinition shape (the registry is in milestone-definitions.ts). Sources:
 *  The Money Guy Show (adapted; `adaptedNote` says how), the Bogleheads, Fidelity, The Millionaire Next Door. */

import { formatPercent, formatSavingsRate } from "@/lib/utils/format";
import type { Focus } from "./focus-topics";
import type { MixSource } from "./published-mix";

export type MilestoneSource =
  | "moneyGuy"
  | "personalFinance"
  | "bogleheads"
  | "fidelity"
  | "millionaireNextDoor"
  | "custom";

export const MILESTONE_SOURCE_LABELS: Record<MilestoneSource, string> = {
  moneyGuy: "Money Guy",
  personalFinance: "r/personalfinance",
  bogleheads: "Bogleheads",
  fidelity: "Fidelity",
  millionaireNextDoor: "Millionaire Next Door",
  custom: "Your goal",
};

type MilestoneGroup =
  | "journey"
  | "custom"
  | "wealth"
  | "saving"
  | "foo"
  | "safety"
  | "housing"
  | "borrowing"
  | "investing";

export const MILESTONE_GROUPS: {
  key: MilestoneGroup;
  title: string;
  blurb: string;
}[] = [
  {
    key: "journey",
    title: "Wealth journey",
    blurb: "The Money Guy Show's seven milestones, from zero to independence.",
  },
  {
    key: "custom",
    title: "Your goals",
    blurb: "Targets you set yourself.",
  },
  {
    key: "foo",
    title: "Financial Order of Operations",
    blurb: "Where the next dollar goes, in order.",
  },
  {
    key: "wealth",
    title: "Wealth",
    blurb: "How your wealth compares with your age and income.",
  },
  { key: "saving", title: "Saving", blurb: "How much of your pay you keep." },
  {
    key: "safety",
    title: "Safety",
    blurb: "Cash and protection for the unexpected.",
  },
  { key: "housing", title: "Home", blurb: "Keeping the house affordable." },
  {
    key: "borrowing",
    title: "Borrowing",
    blurb: "Keeping car and student loans in proportion.",
  },
  {
    key: "investing",
    title: "Investing",
    blurb: "Bogleheads basics, from your linked holdings.",
  },
];

export type MilestoneDefinition = {
  id: string;
  group: MilestoneGroup;
  source: MilestoneSource;
  title: string;
  /** The rule in one line. */
  rule: string;
  /** How The Money Guy Show's version differs from the original source. */
  adaptedNote?: string;
  /** The document a published figure in the rule comes from. */
  publishedSource?: MixSource;
  /** Where you act on it. */
  focus: Focus;
};

// ---------------------------------------------------------------------------
// Thresholds
// ---------------------------------------------------------------------------

/** Money Guy's napkin-math return for "investments save / work harder". Its source works the same
 *  sums ($7,000 a year at 8% needs $87,500; 12.5 times pay), and so does
 *  https://moneyguy.com/episode/on-track-to-becoming-a-multi-millionaire-2026-edition/. */
export const MONEY_GUY_NAPKIN_RETURN = 0.08;
export const MONEY_GUY_NAPKIN_SOURCE: MixSource = {
  publisher: "Money Guy",
  product: "8% growth a year",
  document: "There Are 5 Stages of Wealth Building",
  date: "October 22, 2025",
  url: "https://moneyguy.com/episode/there-are-5-stages-of-wealth-building-where-are-you-financially/",
  note: "They give no reason for the 8%.",
};
export const FIRST_100K = 100_000;
export const ONE_MILLION = 1_000_000;

/** A multiple of gross income by an age; linear between checkpoints. */
export type IncomeCheckpoint = { age: number; multiple: number };

/** The age the income-multiple glide starts from (0× — first full-time pay). */
export const CHECKPOINT_START_AGE = 22;

/** Money Guy: liquid investments (retirement + brokerage + HSA + cash, no home or business) as a
 *  multiple of gross income. 20× at 65 = 80% income replacement × 25 (the 4% rule). */
export const MONEY_GUY_CHECKPOINTS: readonly IncomeCheckpoint[] = [
  { age: 30, multiple: 1 },
  { age: 40, multiple: 3 },
  { age: 50, multiple: 6.5 },
  { age: 60, multiple: 13.7 },
  { age: 65, multiple: 20 },
];

/** Fidelity: retirement savings only, as a multiple of salary. */
export const FIDELITY_CHECKPOINTS: readonly IncomeCheckpoint[] = [
  { age: 30, multiple: 1 },
  { age: 35, multiple: 2 },
  { age: 40, multiple: 3 },
  { age: 45, multiple: 4 },
  { age: 50, multiple: 6 },
  { age: 55, multiple: 7 },
  { age: 60, multiple: 8 },
  { age: 67, multiple: 10 },
];

/** The income-multiple table the household follows — the two disagree
 *  after 40 and measure different money, so only one is shown. */
export const CHECKPOINT_SOURCES = {
  moneyGuy: {
    label: "Money Guy",
    milestoneId: "moneyGuyCheckpoints",
    measures: "liquid investments",
  },
  fidelity: {
    label: "Fidelity",
    milestoneId: "fidelityCheckpoints",
    measures: "retirement savings",
  },
} as const;
export type CheckpointSource = keyof typeof CHECKPOINT_SOURCES;
export const DEFAULT_CHECKPOINT_SOURCE: CheckpointSource = "moneyGuy";

/** The savings-rate rule the household follows — Money Guy's 25% of gross
 *  (retirement and brokerage) or r/personalfinance's 15% (up to 20%) of
 *  pre-tax income into retirement accounts. One is shown. */
export const SAVINGS_TARGET_SOURCES = {
  moneyGuy: { label: "Money Guy 25%", milestoneId: "savingsRate" },
  personalFinance: {
    label: "r/personalfinance 15%",
    milestoneId: "pfRetirementRate",
  },
} as const;
export type SavingsTargetSource = keyof typeof SAVINGS_TARGET_SOURCES;
export const DEFAULT_SAVINGS_TARGET_SOURCE: SavingsTargetSource = "moneyGuy";

/** r/personalfinance: save at least 15%, up to 20%, of pre-tax income for retirement first. */
export const PF_RETIREMENT_RATE = { min: 0.15, upper: 0.2 };

/** r/personalfinance: money for goals sooner than 3–5 years belongs in
 *  savings, CDs or I bonds — not stocks. */
export const GOAL_HORIZON_YEARS = { cash: 3, conservative: 5 };

/** r/personalfinance's bar for good index funds (their test for whether an
 *  employer plan beats an IRA): domestic stock under 0.1%, international
 *  stock under 0.2%, bonds under 0.1%. */
export const PF_FUND_EXPENSE_RATIO = {
  us_equity: 0.001,
  intl_equity: 0.002,
  us_bond: 0.001,
  intl_bond: 0.001,
  tips: 0.001,
} as const;
/** A fund's main category: the bucket known to hold at least this share of the whole fund. */
export const FUND_MAIN_BUCKET_SHARE = 0.6;

/** Money Guy's hyperaccumulation savings rate (of gross pay). */
export const MONEY_GUY_SAVINGS_RATE = 0.25;

/** Months of essential expenses. Money Guy: 3–6 months by FOO step 4. */
export const EMERGENCY_FUND_MONTHS = { min: 3, full: 6, alertBelow: 1 };

/** Money Guy 3/5/25: housing under 25% of gross pay (up to ~30% is reasonable in a high-cost area). */
export const HOUSING_COST_SHARE = { max: 0.25, stretch: 0.3 };

/** Money Guy's 50s milestone: the house paid off (or able to be) by 60. */
export const PAID_OFF_HOME_BY_AGE = 60;

/** The FOO's last step: debt-free, the mortgage included (`foo9`). */
export const FOO_LAST_STEP = 9;

/** Where the levels' names, level 2's steps and level 4's test come from. */
export const WEALTH_LEVELS_GUIDE: MixSource = {
  publisher: "Money Guy",
  product: "5 levels of wealth",
  document: "The 5 Levels of Wealth: Which One Are You On?",
  date: "September 16, 2026",
  url: "https://moneyguy.com/guide/5-levels-of-wealth",
  note: null,
};

/** The FOO steps level 2 asks for, as Money Guy's table has them (WEALTH_LEVELS_GUIDE). */
export const STRATEGY_STEPS: readonly number[] = [1, 2, 3, 4];

/** Level 3's savings rate (of gross pay): Ledgr's choice, the low end of the rates Money Guy gives. */
export const SECURITY_SAVINGS_RATE = 0.15;

/** Money Guy's five levels of wealth, lowest first: what each means, and the test wealthLevels
 *  judges it by, with whose test it is. */
export const WEALTH_LEVELS = [
  {
    level: 1,
    name: "Stability",
    meaning: "You can pay your bills and spend less than you make.",
    test: "Take-home pay covers your budget.",
    testBy: "Ledgr",
  },
  {
    level: 2,
    name: "Strategy",
    meaning:
      "Your money has a plan: savings go somewhere on purpose, and debt and emergencies are under control.",
    test: `Steps ${Math.min(...STRATEGY_STEPS)} to ${Math.max(...STRATEGY_STEPS)} are done, with ${EMERGENCY_FUND_MONTHS.min} months in the emergency fund.`,
    testBy: "Ledgr",
  },
  {
    level: 3,
    name: "Security",
    meaning:
      "You don't sweat the small stuff, and still live within your means.",
    test: `A year of ${formatPercent(MONEY_GUY_NAPKIN_RETURN)} growth on your accounts and cash is at least what you and your employers put in, and you save ${formatSavingsRate(SECURITY_SAVINGS_RATE)} or more of gross pay.`,
    testBy: "Ledgr",
  },
  {
    level: 4,
    name: "Freedom",
    meaning:
      "Your investments could cover what you need, so work becomes a choice.",
    test: "Your net worth is twice Money Guy's formula for your age and income.",
    testBy: "Money Guy",
  },
  {
    level: 5,
    name: "Abundance",
    meaning:
      "Money no longer limits you. It's about purpose, and what you leave behind.",
    test: "You've reached your FI target, or Social Security covers your whole Retirement budget.",
    testBy: "Ledgr",
  },
] as const;
export type WealthLevel = (typeof WEALTH_LEVELS)[number]["level"];

/** Bogleheads 5/25 rebalancing bands: rebalance when an asset class is off its target by more
 *  than 5 percentage points or 25% of the target. */
export const REBALANCE_BANDS = {
  absolute: 0.05,
  relative: 0.25,
  /** The 25%-of-target band only for classes targeted at least this much —
   *  for a small class (a 1–2% cash target) 25% of it is a fraction of a
   *  point, so those are judged on the 5-point band alone. */
  relativeMinTarget: 0.05,
  /** Once a band is breached, every class goes back to its target; gaps
   *  smaller than this aren't worth a trade. */
  minMove: 0.005,
};

/** A blended expense ratio at or below this counts as low cost. */
export const LOW_COST_EXPENSE_RATIO = 0.002;

/** Holdings must cover at least this share of the portfolio to judge the
 *  investing milestones. */
export const HOLDINGS_MIN_COVERAGE = 0.75;

/** A limit counts as filled within this fraction (rounding, a final paycheck). */
export const LIMIT_FILLED_TOLERANCE = 0.99;

// ---------------------------------------------------------------------------
// Custom goals (the checklist is in config/milestone-checklist.ts)
// ---------------------------------------------------------------------------

export const CUSTOM_GOAL_METRICS = {
  netWorth: "Net worth",
  liquid: "Liquid investments (incl. cash)",
  invested: "Invested (no cash)",
  retirement: "Retirement accounts",
  brokerage: "Brokerage accounts",
} as const;

export type CustomGoalMetric = keyof typeof CUSTOM_GOAL_METRICS;

export const MAX_CUSTOM_GOALS = 12;

/**
 * Money Guy's 20/3/8 rule for a car loan: at least `minDownShare` of the
 * price down, a term of at most `maxTermMonths`, and every car payment
 * together at most `maxPaymentShare` of gross monthly pay.
 */
export const CAR_RULE = {
  minDownShare: 0.2,
  maxTermMonths: 36,
  maxPaymentShare: 0.08,
  source: "https://moneyguy.com/faq/cash-to-buy-car/",
} as const;

/** Money Guy's student-loan rule: borrow no more in total than your first-year salary, judged
 *  on the first full year of pay at or after the earliest loan's year, if within
 *  `maxYearsAfterLoan` of it. */
export const STUDENT_LOAN_RULE = {
  maxYearsAfterLoan: 5,
  source:
    "https://moneyguy.com/faq/how-much-student-loan-debt-is-ok-to-take-on",
} as const;

/** Money Guy's "Always Be Buying": monthly over the last `recentMonths` SimpleFIN-covered
 *  months, and in each losing year whether contributions held at `heldUpShare` or more of
 *  the year before. */
export const ALWAYS_BUYING_RULE = {
  recentMonths: 12,
  heldUpShare: 0.9,
} as const;

/** Money Guy's 60/40 rule for raises: at least 60% to saving, at most 40% to lifestyle.
 *  Judged on salary, only for a raise of at least `minRaiseShare` of last year's. */
export const RAISE_RULE = {
  saveShare: 0.6,
  minRaiseShare: 0.01,
  source:
    "https://moneyguy.com/episode/the-1m-mistake-almost-everyone-makes-in-their-30s/",
} as const;

/** Money Guy's high-income line, at or above which the match stops counting toward the 25%
 *  savings rate: $200k for a married couple, $100k for a single filer. A saved
 *  `high_income_threshold` setting replaces both. */
export const HIGH_INCOME_LINE = {
  married: 200_000,
  single: 100_000,
  source:
    "https://moneyguy.com/article/should-you-include-your-employer-match-in-the-20-25-investing-goal",
} as const;

/** Money Guy's Goldilocks rule, by size against invested assets: under 10% invest at once;
 *  at 10% spread over 5 months, one month more per further 5%, at most 12. */
export const GOLDILOCKS_RULE = {
  lumpSumBelow: 0.1,
  startMonths: 5,
  stepShare: 0.05,
  maxMonths: 12,
  source:
    "https://moneyguy.com/article/dollar-cost-averaging-vs-lump-sum-how-to-take-away-the-guess-work",
} as const;
