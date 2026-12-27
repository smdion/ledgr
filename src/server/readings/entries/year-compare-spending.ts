/** Compare Years' spending reading: two years' spending per budget category, side by side. */
import { z } from "zod/v4";
import type { YearSpendingReading } from "@/lib/pure/budget/year-spend";
import type { CompareRow } from "@/lib/pure/net-worth/year-compare";
import type { Missing } from "@/lib/pure/readings/reading-state";
import { zYear } from "@/lib/utils/zod-fields";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  Figure,
  FigureBuilder,
  FigureId,
} from "@/server/readings/envelope";
import { ledgr, where, type LedgrText } from "@/server/readings/ledgr-text";
import { YEAR_COMPARE_SPENDING_MEANINGS as M } from "@/server/readings/meanings/year-compare-spending";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";

const SPECS = {
  spentEarlier: { meaning: M.spentEarlier, basis: "budget" },
  spentLater: { meaning: M.spentLater, basis: "budget" },
  spentChange: { meaning: M.spentChange, basis: "budget" },
  spentChangePercent: { meaning: M.spentChangePercent, basis: "budget" },
} as const;
type F = FigureBuilder<keyof typeof SPECS>;

/** One row's figures; a year not held and a change that can't be worked out are left out. */
function rowFigures(
  f: F,
  { earlier, later, change, changePercent }: CompareRow,
  row: Figure["row"],
  /** Each year's heading, which names the months counted. */
  columns: { earlier: string; later: string },
): FigureId[] {
  const own = (period: string) => ({ row, period });
  return [
    ...(earlier === null
      ? []
      : [f.money("spentEarlier", earlier, own(`in ${columns.earlier}`))]),
    ...(later === null
      ? []
      : [f.money("spentLater", later, own(`in ${columns.later}`))]),
    ...(change === null
      ? []
      : [
          f.money(
            "spentChange",
            change,
            own(`from ${columns.earlier} to ${columns.later}`),
          ),
        ]),
    ...(changePercent === null
      ? []
      : [f.change("spentChangePercent", changePercent, { row })]),
  ];
}

/** Why there is no spending at all; one year missing is one of the notes. */
function missingOf(r: YearSpendingReading): Missing<LedgrText>[] {
  if (r.status === "compared") return [];
  return [
    {
      key: "budgetApp",
      label: ledgr("Budget app's spending"),
      status: r.status === "noBudgetApp" ? "notConnected" : "unavailable",
      says: ledgr(r.sentence),
      enterOn: where("Settings", "Integrations"),
    },
  ];
}

function yearSpendingParts(r: YearSpendingReading, f: F): EnvelopeParts {
  const figures = r.spending
    ? [
        ...rowFigures(
          f,
          r.spending.total,
          ledgr(r.spending.total.label),
          r.spending.columns,
        ),
        ...r.spending.categories.flatMap((c) =>
          rowFigures(
            f,
            c,
            untrusted(c.label, LABEL_LIMIT),
            r.spending!.columns,
          ),
        ),
      ]
    : [];
  return {
    asOf: null,
    ...(r.spending && { scope: ledgr(r.sentence) }),
    answers:
      figures.length > 0 ? [{ basis: "budget", leads: true, figures }] : [],
    missing: missingOf(r),
    notes: r.notes,
    leavesOut: [
      ledgr(
        "Every transaction, payee name, memo and account: only totals per category are sent. The page's card also shows each month, the top merchants and what the budget app budgeted.",
      ),
    ],
  };
}

export const yearCompareSpending = defineReading({
  key: "yearCompareSpending",
  procedure: "projection.readings.getYearCompareSpending",
  shownOn: { page: "Historical", card: "Compare Years" },
  figures: SPECS,
  tool: {
    name: "compare_spending_years",
    answers:
      "Call this for how the household's spending in one calendar year compares with another's, from its budget app (YNAB or Actual Budget): each budget category's spending in both years, the change, and the totals. Years Ledgr hasn't synced are read from the budget app for this answer. When a year is in progress or synced in part, both years count the same months.",
    notFor:
      "It doesn't give this month's or this quarter's spending: spending_by_category does. It doesn't give net worth: compare_years does.",
    input: z.strictObject({
      yearA: zYear.describe("One of the two years."),
      yearB: zYear.describe("The other year. The two must differ."),
    }),
    args: (years) => years,
  },
  read: () => ({ now: new Date(0) }),
  envelope: yearSpendingParts,
});
