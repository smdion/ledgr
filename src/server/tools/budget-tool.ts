/** The chat's budget tool: the active budget. */
import { z } from "zod/v4";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import { storedInteger } from "@/lib/utils/stored-integer";
import {
  BUDGET_MEANINGS as B,
  BUDGET_NOT_SET_UP,
  COLUMN_LEGEND,
} from "@/server/readings/meanings/budget";
import { figure, table } from "./figures";
import { LABEL_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";

/** A budget column's label, or null where the profile names none. */
function labelAt(labels: readonly string[], index: number) {
  const label = labels[index];
  return label === undefined ? null : untrusted(label, LABEL_LIMIT);
}

export const budget = defineTool({
  name: "budget",
  description:
    "Call this for today's budget: the active Budget profile's columns (spending levels), which one is the household's budget, each column's monthly totals and categories with their items, the budget for the year, and the monthly take-home the budget counts. Each figure carries its meaning in `means` or its table's `legend`.",
  input: z.strictObject({}),
  procedure: "budget.computeActiveSummary",
  // The Budget page's column: the saved active column, else the first.
  args: async (_input, caller) => {
    const settings = await caller.settings.appSettings.list();
    const saved = settings.find((s) => s.key === SK_BUDGET_ACTIVE_COLUMN);
    return { selectedColumn: storedInteger(saved?.value, 0) };
  },
  shape: (out, query) => {
    if (out.profile === null)
      return { ready: false as const, answer: BUDGET_NOT_SET_UP };
    const active = clampBudgetColumn(out.profile, query?.selectedColumn ?? 0);
    return {
      ready: true as const,
      profile: untrusted(out.profile.name, LABEL_LIMIT),
      activeColumn: figure(labelAt(out.columnLabels, active), B.activeColumn),
      annualTotal: figure(
        out.weightedAnnualTotal,
        out.columnMonths ? B.annualTotalByMonths : B.annualTotal,
      ),
      netMonthlyIncome: figure(out.netMonthlyIncome, B.netMonthlyIncome),
      columns: table(
        COLUMN_LEGEND,
        out.allColumnResults.map((column, index) => ({
          label: labelAt(out.columnLabels, index),
          active: index === active,
          months: out.columnMonths?.[index] ?? null,
          totalMonthly: column.totalMonthly,
          essentialTotal: column.essentialTotal,
          discretionaryTotal: column.discretionaryTotal,
          categories: column.categories.map((c) => ({
            name: untrusted(c.name, LABEL_LIMIT),
            total: c.total,
            items: c.items.map((i) => ({
              label: untrusted(i.label, LABEL_LIMIT),
              amount: i.amount,
              essential: i.isEssential,
            })),
          })),
        })),
      ),
      warnings: untrustedAll(out.result.warnings),
    };
  },
});
