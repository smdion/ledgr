/**
 * The compare_spending_years envelope carries each category's spending in both years and the
 * totals, on YNAB and Actual alike. A year with no data is left out and named in a note, never
 * sent as $0. No payee, memo, account or transaction is sent.
 */
import "../routers/setup-mocks";
import { describe, expect, it } from "vitest";
import {
  BUDGET_API_SERVICE_VALUES,
  type BudgetApiService,
} from "@/lib/config/budget-apps";
import type { SpendHistory } from "@/lib/pure/budget/spend-window";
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
const reading = (
  service: BudgetApiService,
  through: SpendHistory["cached"]["through"],
) =>
  yearSpendingOf(
    {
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
    },
    2026,
  );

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
