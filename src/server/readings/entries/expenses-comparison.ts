/** The Year-over-Year Comparison reading: spending per budget category against a year before. */
import { z } from "zod/v4";
import {
  COMPARISON_PERIODS,
  comparisonPeriodLabel,
} from "@/lib/config/display-labels/expenses-comparison";
import type { ExpensesComparisonReading } from "@/lib/pure/budget/expenses-comparison";
import type { Missing } from "@/lib/pure/readings/reading-state";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
} from "@/server/readings/envelope";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";
import { EXPENSES_COMPARISON_MEANINGS as M } from "@/server/readings/meanings/expenses-comparison";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";

const SHOWN_ON = { page: "Expenses", card: "Year-over-Year Comparison" };

const SPECS = {
  spent: { meaning: M.spent, basis: "budget" },
  spentBefore: { meaning: M.spentBefore, basis: "budget" },
  spentMore: { meaning: M.spentMore, basis: "budget" },
  spentMorePercent: { meaning: M.spentMorePercent, basis: "budget" },
  totalSpent: { meaning: M.totalSpent, basis: "budget" },
  totalSpentBefore: { meaning: M.totalSpentBefore, basis: "budget" },
} as const;
type F = FigureBuilder<keyof typeof SPECS>;

const INTEGRATIONS = {
  page: ledgr("Settings"),
  card: ledgr("Integrations"),
};

/** Why there is nothing to compare: no budget app, one not synced, or synced days that miss
 *  a period (missing, never $0). */
function missingOf(r: ExpensesComparisonReading): Missing<LedgrText>[] {
  const kind = r.verdict.kind;
  if (kind === "compared" || kind === "nothingSpent") return [];
  return [
    {
      key: kind === "notCovered" ? "syncedDays" : "budgetApp",
      label: ledgr(
        kind === "notCovered" ? "Synced transactions" : "Budget app",
      ),
      status: kind === "noBudgetApp" ? "notConnected" : "unavailable",
      says: ledgr(r.sentence),
      enterOn: INTEGRATIONS,
    },
  ];
}

/** The time each of the reading's amounts is for: this period, the same one a year before,
 *  and the difference between them. */
function periodsOf({ periods: p }: ExpensesComparisonReading) {
  const now =
    p.period === "ytd"
      ? `in ${p.year} to date`
      : `in ${comparisonPeriodLabel(p)} so far`;
  const before =
    p.period === "ytd"
      ? `in the same months of ${p.priorYear}`
      : `in ${comparisonPeriodLabel({ ...p, year: p.priorYear })}`;
  return { now, before, against: `${now}, against a year before` };
}

/** Each category's figures, its row the category's name as the app has it. */
function categoryFigures(r: ExpensesComparisonReading, f: F): FigureId[] {
  const when = periodsOf(r);
  return r.categories.flatMap((c) => {
    const row = untrusted(c.name, LABEL_LIMIT);
    return [
      f.money("spent", c.spent, { row, period: when.now }),
      f.money("spentBefore", c.spentBefore, { row, period: when.before }),
      f.money("spentMore", c.spentMore, { row, period: when.against }),
      ...(c.spentMorePercent === null
        ? []
        : [f.change("spentMorePercent", c.spentMorePercent / 100, { row })]),
    ];
  });
}

function expensesComparisonParts(
  r: ExpensesComparisonReading,
  f: F,
): EnvelopeParts {
  const figures = r.total
    ? [
        ...categoryFigures(r, f),
        f.money("totalSpent", r.total.spent, { period: periodsOf(r).now }),
        f.money("totalSpentBefore", r.total.spentBefore, {
          period: periodsOf(r).before,
        }),
      ]
    : [];
  return {
    asOf: null,
    // The sentence quotes no category name or amount: it is Ledgr's own.
    pageSays: { template: ledgr(r.sentence), figures: [] },
    ...(r.service && {
      scope: ledgr(
        `Spending per budget category in ${comparisonPeriodLabel(r.periods)} and the same months a year before, counted as the Expenses page counts it: transfers and income left out, refunds netted.`,
      ),
    }),
    answers:
      figures.length > 0 ? [{ basis: "budget", leads: true, figures }] : [],
    missing: missingOf(r),
    leavesOut: [
      ledgr(
        "Every transaction, payee name, memo and account: only totals per category are sent.",
      ),
    ],
  };
}

export const expensesComparison = defineReading({
  key: "expensesComparison",
  procedure: "projection.readings.getExpensesComparison",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "spending_by_category",
    answers:
      "Call this for how much the household spent in each budget category this month, quarter or year to date, against the same months a year before, from its budget app (YNAB or Actual Budget): each category's spending in both periods and the change. Each figure's `row` names its category.",
    notFor:
      "It doesn't give spending at one merchant: merchant_spending does. It doesn't give what the budget plans to spend: budget does.",
    input: z.strictObject({
      period: z
        .enum(COMPARISON_PERIODS)
        .optional()
        .describe(
          "month (this calendar month, the default), quarter (this calendar quarter) or ytd (1 January through the end of this month). Each is compared with the same months a year before.",
        ),
    }),
    args: ({ period }) => (period ? { period } : undefined),
  },
  // No Simulation figure here, so no run's age is counted from the instant.
  read: () => ({ now: new Date(0) }),
  envelope: expensesComparisonParts,
});
