/** The budget reading: today's Budget profile at the Budget page's column. */
import { z } from "zod/v4";
import type { Missing } from "@/lib/pure/readings/reading-state";
import {
  BUDGET_MEANINGS as M,
  BUDGET_NOT_SET_UP,
} from "@/server/readings/meanings/budget";
import type { Meaning } from "@/server/tools/figures";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";
import type { QueryOutput } from "@/server/tools/registry";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import type { Recurrence } from "@/server/readings/envelope-types";
import { defineReading } from "@/server/readings/define";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";

const SHOWN_ON = { page: "Budget", card: "Budget" };

const SCOPE = "The active Budget profile's spending";
const spec = (
  meaning: Meaning,
  every: Recurrence = "month",
  dollars: FigureSpec["dollars"] = { today: true },
) =>
  ({
    meaning,
    basis: "budget",
    dollars,
    period: { every },
    scope: SCOPE,
  }) satisfies FigureSpec;
const SPECS = {
  activeMonthlyTotal: spec(M.activeMonthlyTotal),
  otherMonthlyTotal: spec(M.otherMonthlyTotal),
  columnMonths: spec(M.columnMonths, "year", null),
  essentialTotal: spec(M.essentialTotal),
  discretionaryTotal: spec(M.discretionaryTotal),
  categoryTotal: spec(M.categoryTotal),
  itemAmount: spec(M.itemAmount),
  essentialItemAmount: spec(M.essentialItemAmount),
  annualTotal: spec(M.annualTotal, "year"),
  annualTotalByMonths: spec(M.annualTotalByMonths, "year"),
  netMonthlyIncome: {
    ...spec(M.netMonthlyIncome),
    scope: "The household's take-home pay from regular checks, a month",
  },
};

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = QueryOutput<"projection.readings.getBudget">;
type Ready = Extract<Reading, { activeColumn: number }>;

const named = (text: string) => untrusted(text, LABEL_LIMIT);

function readyFigures(r: Ready, f: F): FigureId[] {
  const labelAt = (index: number) =>
    named(r.columnLabels[index] ?? `Column ${index + 1}`);
  const active = r.activeColumn;
  const own = r.allColumnResults[active];
  const weighted = r.columnMonths;
  return [
    f.money(
      weighted ? "annualTotalByMonths" : "annualTotal",
      r.weightedAnnualTotal,
      { row: named(r.profile.name) },
    ),
    ...r.allColumnResults.flatMap((column, index) => [
      f.money(
        index === active ? "activeMonthlyTotal" : "otherMonthlyTotal",
        column.totalMonthly,
        { row: labelAt(index) },
      ),
      ...(weighted?.[index] === undefined
        ? []
        : [f.count("columnMonths", weighted[index], { row: labelAt(index) })]),
    ]),
    ...(own
      ? [
          f.money("essentialTotal", own.essentialTotal, {
            row: labelAt(active),
          }),
          f.money("discretionaryTotal", own.discretionaryTotal, {
            row: labelAt(active),
          }),
          ...own.categories.flatMap((c) => [
            f.money("categoryTotal", c.total, { row: named(c.name) }),
            ...c.items.map((i) =>
              f.money(
                i.isEssential ? "essentialItemAmount" : "itemAmount",
                i.amount,
                {
                  row: {
                    untrusted: `${named(c.name).untrusted} › ${named(i.label).untrusted}`,
                  },
                },
              ),
            ),
          ]),
        ]
      : []),
  ];
}

function budgetParts(r: Reading, f: F): EnvelopeParts {
  if (r.profile === null)
    return {
      asOf: null,
      answers: [],
      missing: [
        {
          key: "budget",
          label: ledgr("Budget"),
          status: "notSetUp",
          says: ledgr(BUDGET_NOT_SET_UP),
          enterOn: { page: ledgr("Budget"), card: ledgr("Budget") },
        },
      ],
    };
  const figures = readyFigures(r, f);
  const income = r.netMonthlyIncome;
  const missing: Missing<LedgrText>[] =
    income === null
      ? [
          {
            key: "netMonthlyIncome",
            label: ledgr("Monthly take-home for the budget"),
            status: "notEntered",
            says: ledgr(
              "No one has a paycheck, so the budget has no take-home.",
            ),
            enterOn: {
              page: ledgr("Profiles"),
              card: ledgr("Salary Profiles"),
            },
          },
        ]
      : [];
  if (income !== null) figures.push(f.money("netMonthlyIncome", income));
  const answer: Answer = { basis: "budget", leads: true, figures };
  return {
    asOf: null,
    scope: ledgr(SCOPE),
    answers: [answer],
    missing,
    notes: r.result.warnings,
  };
}

export const budget = defineReading({
  key: "budget",
  procedure: "projection.readings.getBudget",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "budget",
    answers:
      "Call this for today's budget: the active Budget profile's columns (spending levels), which one is the household's budget, each column's monthly total, the active column's categories and items (an essential item has its own figure), the budget for the year, and the monthly take-home the budget counts. Each figure's `row` names its column, category or item.",
    notFor:
      "It doesn't give what was spent at a merchant: merchant_spending does. It doesn't say whether spending went over or under a budget: compare_spending_years does.",
    input: z.strictObject({}),
    args: () => undefined,
  },
  read: () => ({ now: new Date(0) }),
  envelope: budgetParts,
});
