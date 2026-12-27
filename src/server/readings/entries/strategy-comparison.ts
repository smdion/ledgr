/** The strategy comparison reading: the Withdrawal Strategy Comparison table, one row per
 *  strategy, from the comparison the page last ran. */
import { z } from "zod/v4";
import {
  FALLS_SHORT_REASONS,
  STRATEGY_COMPARISON_NOT_RUN,
} from "@/lib/config/display-labels/strategy-comparison";
import type {
  StrategyComparisonReading,
  StrategyComparisonRow,
} from "@/lib/pure/retirement/strategy-comparison-reading";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import {
  projectionMissing,
  simulationMissing,
} from "@/server/readings/envelopes/missing";
import { ledgr, where } from "@/server/readings/ledgr-text";
import { STRATEGY_COMPARISON_MEANINGS as M } from "@/server/readings/meanings/strategy-comparison";

const SHOWN_ON = { page: "Retirement", card: "Withdrawal Strategy Comparison" };
const fixed = { basis: "fixedReturns" } as const;
const today = { ...fixed, dollars: { today: true } } as const;
const simulated = { basis: "simulation" } as const;
const FIRST = "in the first retirement year";
const AVERAGE = {
  every: "year",
  said: "a year on average in retirement",
} as const;
const SPECS = {
  fallsShort: { meaning: M.fallsShort, ...fixed },
  fallsShortYear: { meaning: M.fallsShortYear, ...fixed },
  fallsShortReason: { meaning: M.fallsShortReason, ...fixed },
  success: { meaning: M.success, ...simulated },
  stability: { meaning: M.stability, ...simulated },
  year1Spending: { meaning: M.year1Spending, ...today, period: FIRST },
  avgSpending: { meaning: M.avgSpending, ...today, period: AVERAGE },
  year1Withdrawal: { meaning: M.year1Withdrawal, ...today, period: FIRST },
  avgWithdrawal: { meaning: M.avgWithdrawal, ...today, period: AVERAGE },
  minWithdrawal: {
    meaning: M.minWithdrawal,
    ...today,
    period: "in the lowest year",
  },
  maxWithdrawal: {
    meaning: M.maxWithdrawal,
    ...today,
    period: "in the highest year",
  },
  legacy: { meaning: M.legacy, ...today, period: "at the plan's end" },
} satisfies Record<string, FigureSpec>;
type F = FigureBuilder<keyof typeof SPECS>;
type Ran = Extract<StrategyComparisonReading, { leads: "baseline" }>;

/** A row's name, marked when it is the active strategy, as the table marks it. */
const rowName = (row: StrategyComparisonRow) =>
  ledgr(row.active ? `${row.label} (active)` : row.label);

/** A row's fixed-return figures, in the table's column order. */
function fixedFiguresOf(row: StrategyComparisonRow, f: F): FigureId[] {
  const extra = { row: rowName(row) };
  const { today: t } = row;
  return [
    f.yesNo("fallsShort", row.fallsShort !== null, extra),
    ...(row.fallsShort
      ? [
          f.year("fallsShortYear", row.fallsShort.when, extra.row),
          f.text(
            "fallsShortReason",
            ledgr(FALLS_SHORT_REASONS[row.fallsShort.reason]),
            extra,
          ),
        ]
      : []),
    f.money("year1Spending", t.year1Spending, extra),
    f.money("avgSpending", t.avgSpending, extra),
    f.money("year1Withdrawal", t.year1Withdrawal, extra),
    f.money("avgWithdrawal", t.avgWithdrawal, extra),
    f.money("minWithdrawal", t.minWithdrawal, extra),
    f.money("maxWithdrawal", t.maxWithdrawal, extra),
    f.money("legacy", t.legacy, extra),
  ];
}

/** A row's Success and Stability; none when the Simulation isn't set up. */
function simulationFiguresOf(row: StrategyComparisonRow, f: F): FigureId[] {
  const extra = { row: rowName(row) };
  return [
    ...(row.successRate === null
      ? []
      : [f.success("success", row.successRate, extra)]),
    ...(row.stabilityRate === null
      ? []
      : [f.success("stability", row.stabilityRate, extra)]),
  ];
}

function ranParts(
  r: Ran,
  f: F,
  leavesOut: EnvelopeParts["leavesOut"],
): EnvelopeParts {
  const fixedFigures = r.rows.flatMap((row) => fixedFiguresOf(row, f));
  const simulationFigures = r.rows.flatMap((row) =>
    simulationFiguresOf(row, f),
  );
  return {
    asOf: null,
    answers: [
      { basis: "fixedReturns", leads: true, figures: fixedFigures },
      ...(simulationFigures.length > 0
        ? [
            {
              basis: "simulation" as const,
              leads: false,
              figures: simulationFigures,
            },
          ]
        : []),
    ],
    missing: r.simulationNotConfigured
      ? [
          simulationMissing(
            { absent: "notConfigured", why: r.simulationNotConfigured },
            SHOWN_ON.card,
          ),
        ]
      : [],
    // A setup note can quote an account name: the envelope sends each as untrusted.
    notes: r.notes,
    leavesOut,
  };
}

function strategyComparisonParts(
  r: StrategyComparisonReading,
  f: F,
): EnvelopeParts {
  const leavesOut = [
    ledgr(
      "Each strategy's year-by-year rows and the chart: only the table's columns are sent, in today's dollars.",
    ),
  ];
  if (r.leads === "baseline") return ranParts(r, f, leavesOut);
  if (r.verdict.kind === "notSetUp")
    return {
      asOf: null,
      answers: [],
      missing: [projectionMissing(r.verdict.why)],
      leavesOut,
    };
  return {
    asOf: null,
    answers: [],
    missing: [
      {
        key: "strategyComparison",
        label: ledgr("Strategy comparison"),
        status: "notRun",
        says: ledgr(STRATEGY_COMPARISON_NOT_RUN),
        enterOn: where("Retirement", "Strategy Comparison"),
      },
    ],
    leavesOut,
  };
}

export const strategyComparison = defineReading({
  key: "strategyComparison",
  procedure: "projection.readings.getStrategyComparison",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "strategy_comparison",
    answers:
      "Call this for the Withdrawal Strategy Comparison: each withdrawal strategy run on the saved plan, with whether and when it falls short at fixed returns, its Success and Stability, what it has the household spend and withdraw, and its legacy, in today's dollars. Each figure's `row` names its strategy; the active one is marked.",
    notFor:
      "It never runs the comparison: when the page hasn't run it for today's settings, it says so. The active strategy's own verdict is retirement_verdict's.",
    input: z.strictObject({}),
    // No input: the server reads the active profiles.
    args: () => undefined,
  },
  read: (r) => ({ now: new Date(r.readAt), run: r.run }),
  envelope: strategyComparisonParts,
});
