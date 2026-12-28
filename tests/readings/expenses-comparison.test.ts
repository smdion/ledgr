/**
 * The spending_by_category envelope carries the Year-over-Year Comparison's sentence and each
 * category's spending in both periods, money out positive, on YNAB and Actual alike. Synced days
 * that miss a period send it as missing, never $0. Category names go as untrusted rows; no
 * transaction, payee, memo or account is sent.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { expensesComparisonReadingOf } from "@/lib/pure/budget/expenses-comparison";
import { comparisonPeriods } from "@/lib/pure/budget/comparison-periods";
import {
  BUDGET_API_SERVICE_VALUES,
  type BudgetApiService,
} from "@/lib/config/budget-apps";
import type { BudgetTransaction } from "@/lib/budget-api/types";
import { shareable } from "@/server/tools/privacy";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const spendingByCategory = readingTool("expensesComparison");

const PRIVATE = [
  "txn-private-1",
  "acct-private-9",
  "Joint Checking Alpha",
  "Corner Cafe Downtown",
  "a note only the household reads",
];

function tx(over: Partial<BudgetTransaction>): BudgetTransaction {
  return {
    id: "txn-private-1",
    accountId: "acct-private-9",
    accountName: "Joint Checking Alpha",
    date: "2026-03-05",
    amount: -200,
    payeeName: "Corner Cafe Downtown",
    categoryId: "c-dining",
    categoryName: "Dining",
    memo: "a note only the household reads",
    cleared: true,
    approved: true,
    deleted: false,
    ...over,
  };
}

const MARCH = comparisonPeriods("month", "2026-03-20");

const compared = (service: BudgetApiService) =>
  expensesComparisonReadingOf({
    service,
    periods: MARCH,
    groups: [
      { name: "Everyday", categories: [{ id: "c-dining", name: "Dining" }] },
    ],
    excludedNames: new Set(),
    cached: {
      transactions: [tx({}), tx({ date: "2025-03-05", amount: -150 })],
      from: "2025-01-01",
      through: "2026-03-20",
    },
  });

const envelopeOf = async (reading: unknown, input = {}) =>
  (await shapedBy(spendingByCategory, reading, input)) as Envelope;

describe("spending_by_category meets the reading contract", () => {
  for (const service of BUDGET_API_SERVICE_VALUES)
    it(`carries the sentence and each category's spending on ${service}, every figure with a meaning`, async () => {
      const reading = compared(service);
      const envelope = await envelopeOf(reading);
      expect(envelope.topic).toBe("expensesComparison");
      expect(envelope.answers.map((a) => a.leads)).toEqual([true]);
      expect(envelope.pageSays?.text).toBe(reading.sentence);
      expect(reading.sentence).toContain(
        "for 03/2026 (2026-03-01 through 2026-03-31, synced through 2026-03-20), against 2025-03-01 through 2025-03-31",
      );
      expect(envelope.figures.map((f) => [f.key, f.display])).toEqual([
        ["expensesComparison.spent", "$200.00"],
        ["expensesComparison.spentBefore", "$150.00"],
        ["expensesComparison.spentMore", "$50.00"],
        ["expensesComparison.spentMorePercent", "+33.3%"],
        ["expensesComparison.totalSpent", "$200.00"],
        ["expensesComparison.totalSpentBefore", "$150.00"],
      ]);
      expect(envelope.figures[0]?.row).toEqual({ untrusted: "Dining" });
      expect(unexplainedFigures(envelope)).toEqual([]);
    });

  for (const service of BUDGET_API_SERVICE_VALUES)
    it(`sends a period the synced days miss as missing, never $0, on ${service}`, async () => {
      // Last synced in December; January's month has no synced day yet.
      const reading = expensesComparisonReadingOf({
        service,
        periods: comparisonPeriods("month", "2027-01-08"),
        groups: [],
        excludedNames: new Set(),
        cached: {
          transactions: [tx({ date: "2026-01-05" })],
          from: "2025-01-01",
          through: "2026-12-30",
        },
      });
      expect(reading.verdict.kind).toBe("notCovered");
      const envelope = await envelopeOf(reading);
      expect(envelope.pageSays?.text).toBe(reading.sentence);
      expect(envelope.answers).toEqual([]);
      expect(envelope.figures).toEqual([]);
      expect(envelope.missing).toMatchObject([
        { key: "syncedDays", status: "unavailable" },
      ]);
    });

  it("sends a net refund below zero and a period with nothing as $0.00, as the page shows them", async () => {
    const reading = expensesComparisonReadingOf({
      service: "ynab",
      periods: MARCH,
      groups: [],
      excludedNames: new Set(),
      cached: {
        transactions: [tx({ amount: 20, categoryId: "c-gift" })],
        from: "2025-01-01",
        through: "2026-03-20",
      },
    });
    expect(reading.categories).toMatchObject([
      { spent: -20, spentMore: -20, spentMorePercent: null },
    ]);
    expect(Object.is(reading.categories[0]?.spentBefore, 0)).toBe(true);
    const envelope = await envelopeOf(reading);
    expect(envelope.figures.map((f) => f.display)).toEqual([
      "-$20.00",
      "$0.00",
      "-$20.00",
      "-$20.00",
      "$0.00",
    ]);
  });

  it("tells a household with no budget app so, with no figures", async () => {
    const envelope = await envelopeOf(
      expensesComparisonReadingOf({ service: null, periods: MARCH }),
    );
    expect(envelope.figures).toEqual([]);
    expect(envelope.pageSays?.text).toContain("No budget app");
    expect(envelope.missing).toMatchObject([
      { key: "budgetApp", status: "notConnected" },
    ]);
  });

  it("tells a budget app not synced yet so", async () => {
    const reading = expensesComparisonReadingOf({
      service: "actual",
      periods: MARCH,
      cached: null,
    });
    const envelope = await envelopeOf(reading);
    expect(reading.verdict.kind).toBe("notSynced");
    expect(envelope.pageSays?.text).toContain("Actual Budget hasn't synced");
    expect(envelope.missing).toMatchObject([
      { key: "budgetApp", status: "unavailable" },
    ]);
  });
});

describe("spending_by_category's input", () => {
  it("takes a period or none, and refuses another", () => {
    const input = spendingByCategory.input;
    expect(input.safeParse({}).success).toBe(true);
    expect(input.safeParse({ period: "ytd" }).success).toBe(true);
    expect(input.safeParse({ period: "week" }).success).toBe(false);
  });
});

describe("spending_by_category's privacy", () => {
  it("sends no transaction row, payee name, memo, account or id, as the registry shares it", async () => {
    for (const service of BUDGET_API_SERVICE_VALUES) {
      const sent = JSON.stringify(
        shareable(await shapedBy(spendingByCategory, compared(service))),
      );
      for (const text of PRIVATE) expect(sent).not.toContain(text);
      expect(sent).not.toMatch(/"payees"|"memo"|"accountName"|"payeeName"/);
    }
  });
});
