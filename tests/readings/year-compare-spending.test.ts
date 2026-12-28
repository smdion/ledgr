/**
 * The compare_spending_years envelope carries each category's spending in both years and the
 * totals, beside the app's budget for the same months, on YNAB and Actual alike. A year with no
 * data or no budget is left out and named in a note, never sent as $0. No payee, memo, account or transaction is sent.
 */
import "../routers/setup-mocks";
import { describe, expect, it } from "vitest";
import {
  BUDGET_API_SERVICE_VALUES,
  type BudgetApiService,
} from "@/lib/config/budget-apps";
import { YEAR_BUDGET_TABLE } from "@/lib/config/display-labels/year-compare-spending";
import type { SpendHistory } from "@/lib/pure/budget/spend-window";
import { budgetMonths, yearBudgetsOf } from "@/lib/pure/budget/year-budget";
import { noYearSpending, yearSpendingOf } from "@/lib/pure/budget/year-spend";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const compareSpending = readingTool("yearCompareSpending");
const input = { yearA: 2025, yearB: 2026 };
const envelopeOf = async (reading: unknown) =>
  (await shapedBy(compareSpending, reading, input)) as Envelope;

const tx = (date: string, amount: number) => ({
  date,
  amount,
  payeeName: "Corner Cafe Downtown",
  categoryId: "c-dining",
  categoryName: "Dining",
  deleted: false,
});
const history = (
  service: BudgetApiService,
  through: SpendHistory["cached"]["through"],
): SpendHistory => ({
  years: { earlier: 2025, later: 2026 },
  service,
  groups: [],
  excludedNames: new Set(),
  cached: {
    transactions: [tx("2025-01-05", -150), tx("2026-03-05", -200)],
    from: "2025-01-01",
    through,
  },
  older: null,
});
const reading = (...of: Parameters<typeof history>) =>
  yearSpendingOf(history(...of), 2026);

/** The same spending beside $15 a month budgeted for `category` in each of `months`. */
const budgetedReading = (
  service: BudgetApiService,
  months: readonly string[],
  category = { id: "c-dining", name: "Dining" },
) => ({
  ...reading(service, "2026-12-31"),
  budget: yearBudgetsOf(
    history(service, "2026-12-31"),
    {
      months: months.map((month) => ({
        month,
        categories: [{ ...category, groupName: "Everyday", budgeted: 15 }],
      })),
    },
    new Set(),
  ),
});
const MONTHS = Object.values(
  budgetMonths(history("ynab", "2026-12-31")),
).flat();
/** The budget figures sent: name, row, amount as shown and its period. */
const budgetSent = (envelope: Envelope) =>
  envelope.figures
    .filter((f) => /\.budget/.test(f.key))
    .map((f) => [f.key.split(".")[1], f.row, f.display, f.period]);

describe("compare_spending_years meets the reading contract", () => {
  it.each(BUDGET_API_SERVICE_VALUES)(
    "carries both years and the change on %s, every figure with a meaning",
    async (service) => {
      const envelope = await envelopeOf(reading(service, "2026-12-31"));
      const four = ["$150.00", "$200.00", "$50.00", "+33.3%"];
      expect(envelope.figures.map((f) => f.display)).toEqual([
        ...four,
        ...four,
      ]);
      expect(envelope.figures.map((f) => f.row)).toEqual([
        ...four.map(() => "Total"),
        ...four.map(() => ({ untrusted: "Dining" })),
      ]);
      expect(envelope.scope).toContain("2025 against 2026 so far");
      expect(unexplainedFigures(envelope)).toEqual([]);
      expect(JSON.stringify(envelope)).not.toContain("Corner Cafe");
    },
  );

  // $15 for 12 months is $180: $150 spent is $30 under, $200 is $20 over.
  it.each(BUDGET_API_SERVICE_VALUES)(
    "sends each year's budget for the same months and the difference on %s",
    async (service) => {
      const envelope = await envelopeOf(budgetedReading(service, MONTHS));
      const rows = ["Total of lines with a budget", { untrusted: "Dining" }];
      expect(budgetSent(envelope)).toEqual([
        ...rows.flatMap((row) => [
          ["budgeted", row, "$180.00", "in 2025"],
          ["budgetDifference", row, "-$30.00", "in 2025"],
        ]),
        ...rows.flatMap((row) => [
          ["budgeted", row, "$180.00", "in 2026 so far"],
          ["budgetDifference", row, "$20.00", "in 2026 so far"],
        ]),
      ]);
      expect(unexplainedFigures(envelope)).toEqual([]);
      expect(envelope.leavesOut).toContain(YEAR_BUDGET_TABLE.note);
    },
  );

  it.each(BUDGET_API_SERVICE_VALUES)(
    "leaves out a year missing a month's budget and names it on %s",
    async (service) => {
      const envelope = await envelopeOf(
        budgetedReading(
          service,
          MONTHS.filter((month) => month !== "2025-02"),
        ),
      );
      const periods = budgetSent(envelope).map(([, , , period]) => period);
      expect(new Set(periods)).toEqual(new Set(["in 2026 so far"]));
      expect(JSON.stringify(envelope.notes)).toContain(
        "No budgeted amounts for 2025",
      );
    },
  );

  it.each(BUDGET_API_SERVICE_VALUES)(
    "sends no budget, not $0, for a spent category with no budget record on %s",
    async (service) => {
      const envelope = await envelopeOf(
        budgetedReading(service, MONTHS, { id: "c-gifts", name: "Gifts" }),
      );
      const rows = budgetSent(envelope).map(([, row]) => row);
      expect(rows).toContainEqual({ untrusted: "Gifts" });
      expect(rows).not.toContainEqual({ untrusted: "Dining" });
    },
  );

  it("sends a year with no data as a note, never $0", async () => {
    const envelope = await envelopeOf(reading("ynab", "2025-12-31"));
    expect(new Set(envelope.figures.map((f) => f.key))).toEqual(
      new Set(["yearCompareSpending.spentEarlier"]),
    );
    expect(JSON.stringify(envelope.notes)).toContain("No spending for 2026");
  });

  it("sends no budget app as missing", async () => {
    const envelope = await envelopeOf(noYearSpending(null));
    expect(envelope.answers).toEqual([]);
    expect(envelope.missing).toMatchObject([
      { key: "budgetApp", status: "notConnected" },
    ]);
  });
});
