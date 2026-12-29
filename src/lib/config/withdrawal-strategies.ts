// Withdrawal-strategy configuration: the ONLY place strategy-specific knowledge lives (names come
// from withdrawal-strategy-names.ts); the engine only reads properties like `spendingRule`.
// References: Morningstar "State of Retirement Income: 2025"

import { DEFAULT_ENDOWMENT_ROLLING_YEARS } from "../constants";
import {
  WITHDRAWAL_STRATEGY_NAMES,
  type WithdrawalStrategyName,
  type WithdrawalStrategyType,
} from "./withdrawal-strategy-names";

type ParamFieldType = "percent" | "number" | "boolean";

/** Analyzer lever — how adjusting this param affects retirement outcomes. */
type ParamLever = {
  /** Change to apply. Relative: -0.5 = halve current value.
   *  Absolute: -0.005 = subtract 0.5 percentage points. */
  delta: number;
  /** Whether delta is relative to current value or an absolute offset. */
  unit: "relative" | "absolute";
  /** Which outcome metric this lever primarily improves. */
  targets: readonly ("survival" | "smoothness")[];
};

type ParamField = {
  key: string;
  /** The retirement_settings column (Drizzle name) the value is stored in. */
  column: string;
  label: string;
  type: ParamFieldType;
  min?: number;
  max?: number;
  step?: number;
  default: number | boolean;
  /** Stored as a whole number; the API takes an integer within min–max. */
  integer?: true;
  /** How a number's choices read: "Age 90", "5 years"; unset, a multiple ("1.5x"). */
  shownAs?: "age" | "years";
  /** The column may be null, which means this default. */
  nullable?: true;
  tooltip?: string;
  /** Fields sharing the same group render side-by-side as a visual pair. */
  group?: string;
  /** Analyzer lever config — when present, the analyzer tests adjusting this param. */
  lever?: ParamLever;
  /** A limit on the change from last year, not a share of the first withdrawal. */
  yearOverYear?: true;
};

/** Where a strategy's spending comes from. */
export type SpendingRule = {
  /** Year 1: the Retirement budget ("budget"); the budget, with its draw (less Social Security)
   *  over the balance kept as the anchor rate ("budget_anchor"); the strategy's own Withdrawal %
   *  of the balance; or a formula on the balance (IRS factor, age table). */
  yearOne: "budget" | "budget_anchor" | "own_percent" | "formula";
  /** Later years: last year's amount raised by the Spending raise; grown by inflation
   *  (less a decline); or re-sized from the balance. */
  laterYears: "raise" | "inflation" | "balance";
  /** Until the RMD age it spends the Retirement budget grown by inflation (Required Withdrawal). */
  budgetUntil?: "rmd_age";
};

/** How a SpendingRule reads the Retirement budget (retirementBudgetUse): every year, year 1 only,
 *  until the RMD age, or only as the reference. */
export type BudgetUse =
  "year_one_and_later" | "year_one" | "before_rmd_age" | "reference";

/** Strategy guide content — rendered by the Strategy Guide panel. */
type StrategyGuide = {
  /** How the strategy works (plain language). */
  how: string;
  strengths: readonly string[];
  weaknesses: readonly string[];
  /** Who this strategy is best for. */
  bestFor: string;
  /** What moves this strategy's Lifetime Stability ring ("vs budget"). */
  stabilityNote: string;
};

type WithdrawalStrategyConfig = WithdrawalStrategyName & {
  /** Abbreviated label for chart legends. */
  shortLabel: string;
  /** One-line explanation. */
  description: string;
  /** Morningstar paper citation. */
  morningstarRef: string | null;
  /** Where year 1's spending comes from and what moves later years. */
  spendingRule: SpendingRule;
  /** Params the engine reads that no field edits, keyed by param name. */
  fixedParams?: Readonly<Record<string, number>>;
  paramFields: readonly ParamField[];
  /** Reacts only to return VOLATILITY (guardrails, loss years), which the smooth projection never
   *  has: the Yearly Stability chart hides its deterministic bars (spending-stability-chart.tsx). */
  reactsToVolatility: boolean;
  /** Strategy guide content for the flyout panel. */
  guide: StrategyGuide;
};

// THE CONFIG — one entry per withdrawal strategy

export const WITHDRAWAL_STRATEGY_CONFIG = {
  fixed: {
    ...WITHDRAWAL_STRATEGY_NAMES.fixed,
    shortLabel: "Fixed",
    description:
      "Constant withdrawal, raised by your Spending raise — the classic safe withdrawal rate approach",
    morningstarRef: "Base Case",
    spendingRule: { yearOne: "budget", laterYears: "raise" },
    reactsToVolatility: false,
    paramFields: [],
    guide: {
      how: "Your first-year withdrawal is set by your Retirement budget. Each later year, that amount grows by your Spending raise, in dollars, or by inflation when the raise follows inflation. A raise below inflation lowers your buying power each year.",
      strengths: [
        "Predictable, stable income — you know exactly what to expect each year",
        "Simple to understand and implement",
      ],
      weaknesses: [
        "No feedback loop — spending ignores portfolio performance entirely",
        "In bad markets, you withdraw the same dollar amount from a shrinking portfolio, accelerating depletion",
        "In good markets, you leave money on the table (large unspent legacy)",
      ],
      bestFor:
        "Retirees who prioritize income certainty and set a Retirement budget that is a conservative share of the balance.",
      stabilityNote:
        'Spending stays on your Retirement budget while the money lasts. Once it runs out, a year counts against "vs budget" unless Social Security covers {stabilityFloor} of the budget.',
    },
  },

  forgo_inflation_after_loss: {
    ...WITHDRAWAL_STRATEGY_NAMES.forgo_inflation_after_loss,
    shortLabel: "Forgo Infl.",
    description:
      "Skip the Spending raise in years following a portfolio loss — cumulative real cuts",
    morningstarRef: "Method 1",
    spendingRule: { yearOne: "budget", laterYears: "raise" },
    reactsToVolatility: true,
    paramFields: [],
    guide: {
      how: "Identical to Fixed, except: if the portfolio had a negative return last year, this year's spending stays flat (no Spending raise). This creates cumulative real spending cuts over time.",
      strengths: [
        "Simple, conservative tweak to Fixed",
        "Automatically reduces spending pressure after bad years",
        "Higher sustainable withdrawal rate than Fixed (~4.4% vs ~3.9%)",
      ],
      weaknesses: [
        'Skipped raises are permanent — spending never "catches up" after market recovery',
        "Multiple consecutive loss years compound the real spending cut",
        "Still no upside feedback — doesn't increase spending after strong gains",
      ],
      bestFor:
        "Retirees who want slightly higher initial spending with a modest safety valve.",
      stabilityNote:
        'Each skipped raise keeps spending below your Retirement budget, until any later budget change by year. After enough of them, a year can fall below {stabilityFloor} of it and count against "vs budget".',
    },
  },

  rmd_spending: {
    ...WITHDRAWAL_STRATEGY_NAMES.rmd_spending,
    shortLabel: "Required Withdrawal",
    description:
      "Withdraw what the IRS factor for required withdrawals gives each year, scaled by a multiplier",
    morningstarRef: "Method 2",
    spendingRule: {
      yearOne: "formula",
      laterYears: "balance",
      budgetUntil: "rmd_age",
    },
    reactsToVolatility: false,
    paramFields: [
      {
        key: "rmdMultiplier",
        column: "rmdMultiplier",
        label: "Required Withdrawal Multiplier",
        type: "number",
        min: 0.5,
        max: 3.0,
        step: 0.1,
        default: 1.0,
        tooltip:
          "Multiplier applied to the IRS required withdrawal. 1.0 = the standard amount.",
        lever: {
          delta: -0.2,
          unit: "relative",
          targets: ["survival", "smoothness"],
        },
      },
      {
        key: "ssInAmount",
        column: "rmdSsInAmount",
        label: "Social Security comes out of this amount",
        type: "boolean",
        nullable: true,
        default: false,
        tooltip:
          "Off (the method as published): the amount is what leaves the portfolio each year, and Social Security comes on top of it. On: the amount is your spending, and Social Security pays part of it — less leaves the portfolio once it starts.",
      },
    ],
    guide: {
      how: "Once a person's required withdrawals begin (73, or 75 if born 1960 or later), withdraw their balance divided by the IRS life expectancy factor. An optional multiplier scales each year's amount. Before that age, a person's share of your Retirement budget, grown with inflation, is spent.",
      strengths: [
        "Self-correcting once required withdrawals begin: a multiplier of 1 or less takes only a share of what's left each year. Above 1 it can run the portfolio out, and so can the budget-funded years before then",
        "Spending naturally increases as time horizon shortens (higher % in later years)",
        "Backed by actuarial tables designed for lifetime distribution",
      ],
      weaknesses: [
        "Spending swings year to year (directly tied to portfolio balance)",
        "Early retirement gap — no guidance before required withdrawals begin, falls back to fixed spending",
        "Rising withdrawal percentages in very old age (10%+ at 95) may exceed needs",
      ],
      bestFor:
        "Retirees comfortable with variable income who want a rules-based, self-correcting approach.",
      stabilityNote:
        'Once each person\'s required withdrawals begin, their share of spending follows their balance, not your Retirement budget. A year below {stabilityFloor} of the budget counts against "vs budget".',
    },
  },

  guyton_klinger: {
    ...WITHDRAWAL_STRATEGY_NAMES.guyton_klinger,
    shortLabel: "G-K",
    description:
      "Dynamic spending guardrails that increase or decrease withdrawals based on portfolio performance",
    morningstarRef: "Method 3",
    spendingRule: { yearOne: "budget_anchor", laterYears: "raise" },
    reactsToVolatility: true,
    paramFields: [
      {
        key: "upperGuardrail",
        column: "gkUpperGuardrail",
        label: "Upper Guardrail",
        type: "percent",
        min: 0.5,
        max: 1.0,
        step: 0.01,
        default: 0.8,
        tooltip:
          "If current withdrawal rate drops below anchor rate × this factor, increase spending (prosperity rule).",
        group: "prosperity",
      },
      {
        key: "increasePercent",
        column: "gkIncreasePct",
        label: "Increase %",
        type: "percent",
        min: 0.01,
        max: 0.3,
        step: 0.01,
        default: 0.1,
        tooltip:
          "Spending increase when upper guardrail triggers (portfolio outperforming).",
        group: "prosperity",
        lever: { delta: -0.5, unit: "relative", targets: ["survival"] },
      },
      {
        key: "lowerGuardrail",
        column: "gkLowerGuardrail",
        label: "Lower Guardrail",
        type: "percent",
        min: 1.0,
        max: 2.0,
        step: 0.01,
        default: 1.2,
        tooltip:
          "If current withdrawal rate exceeds anchor rate × this factor, decrease spending (capital preservation rule). Off in the Projection's final 15 years.",
        group: "preservation",
      },
      {
        key: "decreasePercent",
        column: "gkDecreasePct",
        label: "Decrease %",
        type: "percent",
        min: 0.01,
        max: 0.3,
        step: 0.01,
        default: 0.1,
        tooltip:
          "Spending decrease when lower guardrail triggers (portfolio underperforming).",
        group: "preservation",
        lever: { delta: -0.5, unit: "relative", targets: ["smoothness"] },
      },
      {
        key: "skipInflationAfterLoss",
        column: "gkSkipInflationAfterLoss",
        label: "Skip Inflation After Loss",
        type: "boolean",
        default: true,
        tooltip:
          "After a year the portfolio lost money, skip the Spending raise when the raised withdrawal rate would be above the anchor rate (Guyton and Klinger's withdrawal rule).",
      },
    ],
    guide: {
      how: "Start with your Retirement budget, raised by your Spending raise each year. The rate it starts from is the anchor rate. The Upper Guardrail is {upperGuardrail} of the anchor rate by default. If your current withdrawal rate drops below it (the portfolio is doing well), raise spending by the Increase % ({increasePercent} by default). The Lower Guardrail is {lowerGuardrail} of the anchor rate by default. If your rate rises above it (the portfolio is struggling), cut spending by the Decrease % ({decreasePercent} by default). After a loss year, it also skips the Spending raise if the raised amount's rate would be above the anchor rate. This is Skip Inflation After Loss, {skipInflationAfterLoss} by default. The cut stops in the Projection's final 15 years; the raise doesn't. The withdrawal rate is spending less Social Security, with tax left out, over the portfolio's balance at the end of last year. Each raise or cut is that percentage of that amount. Social Security starting moves the anchor rate with it, so it's never read as a market gain.",
      strengths: [
        "Strong portfolio protection — the cuts slow withdrawals while the portfolio struggles",
        "Responds to both good and bad markets with clear, rule-based adjustments",
        "Well-researched (Guyton & Klinger 2006, widely used by financial planners)",
      ],
      weaknesses: [
        "Spending cuts can compound — several cuts stack multiplicatively",
        "Very conservative on the upside — massive portfolio growth may produce only modest spending increases",
        "The withdrawal rule (skip inflation after loss) adds to real spending erosion",
        "Can leave very large unspent legacies while restricting current spending",
      ],
      bestFor:
        "Retirees who prioritize portfolio survival and accept variable income for safety.",
      stabilityNote:
        'Guardrail cuts and skipped raises can take spending below your Retirement budget. Enough of them can take a year below {stabilityFloor} of it, which counts against "vs budget".',
    },
  },

  spending_decline: {
    ...WITHDRAWAL_STRATEGY_NAMES.spending_decline,
    shortLabel: "Decline",
    description:
      "Annual real spending decline reflecting reduced consumption in later retirement (Morningstar's 2%, from EBRI data)",
    morningstarRef: "Method 4",
    spendingRule: { yearOne: "budget", laterYears: "inflation" },
    reactsToVolatility: false,
    paramFields: [
      {
        key: "annualDeclineRate",
        column: "sdAnnualDeclineRate",
        label: "Annual Decline Rate",
        type: "percent",
        min: 0.005,
        max: 0.05,
        step: 0.005,
        default: 0.02,
        tooltip:
          "Annual real spending decline rate. 2% is Morningstar's steady-rate reading of EBRI spending data.",
        lever: { delta: 0.5, unit: "relative", targets: ["survival"] },
      },
    ],
    guide: {
      how: "Based on Morningstar's 2% a year, its steady-rate reading of EBRI spending data. Spending grows with CPI (maintaining nominal value) but the {annualDeclineRate} real decline means purchasing power intentionally reduces each year.",
      strengths: [
        "Matches actual retiree behavior — most people spend less as they age",
        "Higher initial withdrawal rate than Fixed (~5.0% vs ~3.9%)",
        "Very conservative over time — builds large legacy",
      ],
      weaknesses: [
        "No market feedback — spending follows a predetermined schedule regardless of portfolio performance",
        "May under-spend in later years when healthcare costs actually increase",
      ],
      bestFor:
        "Retirees who want higher early spending and expect to naturally slow down.",
      stabilityNote:
        'With the default {annualDeclineRate} decline, a Spending raise that follows inflation and no budget changes, year 16 falls below {stabilityFloor} of your Retirement budget. A Projection that reaches that year reads 0% "vs budget", by design.',
    },
  },

  constant_percentage: {
    ...WITHDRAWAL_STRATEGY_NAMES.constant_percentage,
    shortLabel: "Const %",
    description:
      "Fixed percentage of current portfolio balance each year, with a floor to prevent severe cuts",
    morningstarRef: "Method 5",
    spendingRule: { yearOne: "own_percent", laterYears: "balance" },
    reactsToVolatility: false,
    paramFields: [
      {
        key: "withdrawalPercent",
        column: "cpWithdrawalPercent",
        label: "Withdrawal %",
        type: "percent",
        min: 0.02,
        max: 0.1,
        step: 0.005,
        default: 0.05,
        tooltip: "Percentage of current portfolio balance withdrawn each year.",
        lever: {
          delta: -0.2,
          unit: "relative",
          targets: ["survival", "smoothness"],
        },
      },
      {
        key: "floorPercent",
        column: "cpFloorPercent",
        label: "Floor (% of Initial)",
        type: "percent",
        min: 0.5,
        max: 1.0,
        step: 0.05,
        default: 0.9,
        tooltip:
          "Minimum withdrawal as a percentage of the initial withdrawal amount.",
        lever: { delta: -0.1, unit: "relative", targets: ["survival"] },
      },
      {
        key: "ssInAmount",
        column: "cpSsInAmount",
        label: "Social Security comes out of this amount",
        type: "boolean",
        nullable: true,
        default: false,
        tooltip:
          "Off (the method as published): the amount is what leaves the portfolio each year, and Social Security comes on top of it. On: the amount is your spending, and Social Security pays part of it — less leaves the portfolio once it starts.",
      },
    ],
    guide: {
      how: "Each year, withdraw {withdrawalPercent} of whatever your portfolio is worth. A nominal floor at {floorPercent} of your initial withdrawal prevents the most severe cuts. Taking a percentage of what's left keeps the portfolio from running out, unless the floor holds withdrawals up after deep losses.",
      strengths: [
        "Self-correcting — spending automatically adjusts to portfolio performance",
        "Rarely runs out: only the floor can draw the portfolio down to zero",
        "Simple to understand and implement",
      ],
      weaknesses: [
        "Income swings with the market — a 30% portfolio drop means a ~30% spending cut",
        "The nominal floor erodes in real terms over time",
        "Spending follows the balance, so a weak market can leave it short of your Retirement budget",
      ],
      bestFor:
        "Retirees with guaranteed income (SS, pensions) covering essentials, using portfolio for variable discretionary spending.",
      stabilityNote:
        'Spending follows the balance, not your Retirement budget. A year below {stabilityFloor} of the budget counts against "vs budget".',
    },
  },

  endowment: {
    ...WITHDRAWAL_STRATEGY_NAMES.endowment,
    shortLabel: "Endow.",
    description:
      "Fixed percentage of N-year rolling average balance — smooths swings like an endowment fund",
    morningstarRef: "Method 6",
    spendingRule: { yearOne: "own_percent", laterYears: "balance" },
    reactsToVolatility: false,
    paramFields: [
      {
        key: "withdrawalPercent",
        column: "enWithdrawalPercent",
        label: "Withdrawal %",
        type: "percent",
        min: 0.02,
        max: 0.1,
        step: 0.005,
        default: 0.05,
        tooltip:
          "Percentage of the rolling average balance withdrawn each year.",
        lever: {
          delta: -0.2,
          unit: "relative",
          targets: ["survival", "smoothness"],
        },
      },
      {
        key: "rollingYears",
        column: "enRollingYears",
        label: "Rolling Window (years)",
        type: "number",
        integer: true,
        shownAs: "years",
        min: 3,
        max: 20,
        step: 1,
        default: DEFAULT_ENDOWMENT_ROLLING_YEARS,
        tooltip:
          "Number of years for the rolling average balance calculation. A longer window smooths bigger swings at the cost of responsiveness.",
        lever: { delta: 0.5, unit: "relative", targets: ["smoothness"] },
      },
      {
        key: "floorPercent",
        column: "enFloorPercent",
        label: "Floor (% of Initial)",
        type: "percent",
        min: 0.5,
        max: 1.0,
        step: 0.05,
        default: 0.9,
        tooltip:
          "Minimum withdrawal as a percentage of the initial withdrawal amount.",
      },
      {
        key: "ssInAmount",
        column: "enSsInAmount",
        label: "Social Security comes out of this amount",
        type: "boolean",
        nullable: true,
        default: false,
        tooltip:
          "Off (the method as published): the amount is what leaves the portfolio each year, and Social Security comes on top of it. On: the amount is your spending, and Social Security pays part of it — less leaves the portfolio once it starts.",
      },
    ],
    guide: {
      how: "Withdraw {withdrawalPercent} of the {rollingYears}-year rolling average portfolio balance. This smooths out year-to-year market swings. A nominal floor at {floorPercent} of initial withdrawal prevents severe cuts.",
      strengths: [
        "Smoother income than Constant Percentage — the rolling average dampens the swings",
        "Averages the balance over time, as university endowments often do (Morningstar's Method 6)",
        "Self-correcting like Constant Percentage",
      ],
      weaknesses: [
        "Slower to recover after market downturns (averaging lags behind recovery)",
        "Slower to benefit from market gains for the same reason",
        "Spending still follows the balance, so a long downturn can leave it short of your Retirement budget",
      ],
      bestFor:
        "Retirees who want portfolio-linked spending but with smaller year-to-year swings in income.",
      stabilityNote:
        'Spending follows the average balance, not your Retirement budget. Averaging slows both cuts and recoveries, so "vs budget" isn\'t always higher than with Constant Percentage.',
    },
  },

  vanguard_dynamic: {
    ...WITHDRAWAL_STRATEGY_NAMES.vanguard_dynamic,
    shortLabel: "Vanguard",
    description:
      "Base percentage of balance with ceiling and floor on year-over-year spending changes",
    morningstarRef: "Method 8",
    spendingRule: { yearOne: "own_percent", laterYears: "balance" },
    reactsToVolatility: false,
    paramFields: [
      {
        key: "basePercent",
        column: "vdBasePercent",
        label: "Base Withdrawal %",
        type: "percent",
        min: 0.02,
        max: 0.1,
        step: 0.005,
        default: 0.05,
        tooltip: "Base percent of balance, plus inflation every later year.",
        lever: {
          delta: -0.2,
          unit: "relative",
          targets: ["survival", "smoothness"],
        },
      },
      {
        key: "ceilingPercent",
        column: "vdCeilingPercent",
        label: "Ceiling (max real YoY increase)",
        type: "percent",
        min: 0.01,
        max: 0.15,
        step: 0.005,
        default: 0.05,
        tooltip:
          "Maximum year-over-year increase in inflation-adjusted spending ({ceilingPercent} by default: real spending can grow at most {ceilingPercent} a year; the year's inflation is added on top).",
      },
      {
        key: "floorPercent",
        column: "vdFloorPercent",
        yearOverYear: true,
        label: "Floor (max real YoY decrease)",
        type: "percent",
        min: 0.01,
        max: 0.1,
        step: 0.005,
        default: 0.025,
        tooltip:
          "Maximum year-over-year decrease in inflation-adjusted spending ({floorPercent} by default: real spending can fall at most {floorPercent} a year; the year's inflation is added on top, so the dollars still rise once inflation is a little above the Floor).",
        lever: { delta: -0.4, unit: "relative", targets: ["smoothness"] },
      },
      {
        key: "ssInAmount",
        column: "vdSsInAmount",
        label: "Social Security comes out of this amount",
        type: "boolean",
        nullable: true,
        default: false,
        tooltip:
          "Off (the method as published): the amount is what leaves the portfolio each year, and Social Security comes on top of it. On: the amount is your spending, and Social Security pays part of it — less leaves the portfolio once it starts.",
      },
    ],
    guide: {
      how: "Take the Base Withdrawal % of your portfolio's balance at the end of last year ({basePercent} by default). The withdrawal can rise at most the Ceiling over last year's spending ({ceilingPercent} by default), and fall at most the Floor ({floorPercent} by default). Then add this year's inflation. So the limits are on inflation-adjusted spending, as the published method has them. At 3% inflation, a year at a 2.5% floor still spends about 0.4% more dollars than last year. This creates a smoother income stream than pure Constant Percentage.",
      strengths: [
        "Excellent downside protection — real spending can fall each year only by the Floor ({floorPercent} by default), not 30%+",
        "With the defaults, a tighter floor than ceiling favors steady spending",
        "Based on Vanguard research (2012), well-tested methodology",
        "Spending moves with the balance within the ceiling and floor, so withdrawals shrink as the portfolio falls",
      ],
      weaknesses: [
        "Compounding floor cuts ({floorPercent} a year by default) during prolonged bear markets can still erode spending significantly",
        "Slow to recover spending after downturns (the Ceiling, {ceilingPercent} by default, limits the bounce-back)",
        "No absolute floor — spending can drift down indefinitely through compounding small cuts",
      ],
      bestFor:
        "Retirees who want portfolio-linked spending with strong short-term income stability.",
      stabilityNote:
        'Spending follows the balance, not your Retirement budget. The Floor limits each year\'s cut after inflation, but cuts add up over a long weak market. They can take a year below {stabilityFloor} of the budget, which counts against "vs budget".',
    },
  },

  vpw: {
    ...WITHDRAWAL_STRATEGY_NAMES.vpw,
    shortLabel: "VPW",
    description:
      "Bogleheads' Variable Percentage Withdrawal — a percentage of the balance that rises with age and allocation, spending the portfolio down by a set age",
    morningstarRef: null,
    spendingRule: { yearOne: "formula", laterYears: "balance" },
    reactsToVolatility: false,
    fixedParams: {
      // The real returns the published table is built on.
      stockReturn: 0.05,
      bondReturn: 0.019,
      // Used when the projection has no asset allocation.
      stockShare: 0.6,
    },
    paramFields: [
      {
        key: "cap",
        column: "vpwCap",
        label: "Most it reaches",
        type: "percent",
        nullable: true,
        min: 0.05,
        max: 0.2,
        step: 0.005,
        default: 0.1,
        tooltip:
          "The withdrawal percentage stops growing when it reaches this cap, and holds there. Bogleheads suggests 10%.",
        lever: { delta: -0.2, unit: "relative", targets: ["survival"] },
      },
      {
        key: "endAge",
        column: "vpwEndAge",
        label: "Table runs to age",
        type: "number",
        integer: true,
        shownAs: "age",
        nullable: true,
        min: 90,
        max: 110,
        step: 1,
        default: 100,
        tooltip:
          "The age the percentages are built to spend the portfolio by. The published table runs to 100.",
        lever: { delta: 5, unit: "absolute", targets: ["survival"] },
      },
      {
        key: "ssInAmount",
        column: "vpwSsInAmount",
        label: "Social Security comes out of this amount",
        type: "boolean",
        nullable: true,
        default: false,
        tooltip:
          "Off (the method as published): the amount is what leaves the portfolio each year, and Social Security comes on top of it. On: the amount is your spending, and Social Security pays part of it — less leaves the portfolio once it starts.",
      },
    ],
    guide: {
      how: "Each year, withdraw a percentage of the portfolio that depends on your age and how much is in stocks. For a couple, the age is the younger spouse's. The percentage is the payment that spends the balance by the end age ({endAge} by default), at 5% real for stocks and 1.9% for bonds. At 65 with 60% stocks and the defaults, it's 5.0%. It rises every year and stops growing at the cap you set ({cap} by default). Social Security comes on top.",
      strengths: [
        "Spends the portfolio down on purpose; with the cap on, some balance remains at the end",
        "Self-correcting: the withdrawal follows the balance, so it can't run out before the end age",
        "Simple yearly rule with a published table to check against",
      ],
      weaknesses: [
        "Income moves with the market, like any percentage-of-balance method",
        "Spending rises late in life as the percentage climbs; living past the end age leaves little",
        "Bogleheads suggests buying an annuity around 80 to cover living past 100 — Ledgr doesn't model that",
      ],
      bestFor:
        "Retirees who want to spend their savings fully, with Social Security or pensions as the floor.",
      stabilityNote:
        'Spending follows the balance and age, not your Retirement budget. A year below {stabilityFloor} of the budget counts against "vs budget".',
    },
  },
} as const satisfies Record<WithdrawalStrategyType, WithdrawalStrategyConfig>;

export type { WithdrawalStrategyType };

// Query helpers — all derived from config

/** All strategy keys as a Zod-compatible tuple. */
export const WITHDRAWAL_STRATEGY_VALUES = Object.keys(
  WITHDRAWAL_STRATEGY_CONFIG,
) as [WithdrawalStrategyType, ...WithdrawalStrategyType[]];

export function getAllStrategyKeys(): WithdrawalStrategyType[] {
  return Object.keys(WITHDRAWAL_STRATEGY_CONFIG) as WithdrawalStrategyType[];
}

/** Get full config for a strategy. */
export function getStrategyMeta(
  key: WithdrawalStrategyType,
): WithdrawalStrategyConfig {
  return WITHDRAWAL_STRATEGY_CONFIG[key];
}

type FieldsOf<K extends WithdrawalStrategyType> =
  (typeof WITHDRAWAL_STRATEGY_CONFIG)[K]["paramFields"][number];
/** A strategy param field, with its literal key, column and flags. */
export type StrategyParamField = FieldsOf<WithdrawalStrategyType>;
/** A retirement_settings column a strategy param is stored in. */
export type StrategyParamColumn = StrategyParamField["column"];
/** A strategy's params with nothing stored: each field's default, and its
 *  fixed params. */
export type StrategyDefaults<K extends WithdrawalStrategyType> = {
  [F in FieldsOf<K> as F["key"]]: F["type"] extends "boolean"
    ? boolean
    : number;
} & ((typeof WITHDRAWAL_STRATEGY_CONFIG)[K] extends { fixedParams: infer P }
  ? P
  : unknown);

/** Default params for a strategy, from its param fields' defaults. */
export function getStrategyDefaults<K extends WithdrawalStrategyType>(
  key: K,
): StrategyDefaults<K> {
  const cfg: WithdrawalStrategyConfig = WITHDRAWAL_STRATEGY_CONFIG[key];
  const fromFields = cfg.paramFields.map((f) => [f.key, f.default] as const);
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- built from the same fields StrategyDefaults maps
  return {
    ...cfg.fixedParams,
    ...Object.fromEntries(fromFields),
  } as StrategyDefaults<K>;
}

/** Every strategy's param fields, in config order. */
export function strategyParamFields(): StrategyParamField[] {
  return getAllStrategyKeys().flatMap((k) => [
    ...WITHDRAWAL_STRATEGY_CONFIG[k].paramFields,
  ]);
}
