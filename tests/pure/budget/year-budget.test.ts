/**
 * The budget app's own month budgets beside what was spent, per year, over the months the spending
 * counts. A year with a month the app has no record of is null, never $0.
 */
import { describe, expect, it } from "vitest";
import type { MonthBudget } from "@/lib/pure/budget/month-budget";
import type { PayeeTransaction } from "@/lib/pure/budget/merchant-spend";
import type { SpendHistory } from "@/lib/pure/budget/spend-window";
import { budgetMonths, yearBudgetsOf } from "@/lib/pure/budget/year-budget";

const tx = (
  date: string,
  amount: number,
  categoryId: string,
  categoryName: string,
): PayeeTransaction => ({
  date,
  amount,
  payeeName: "Corner Cafe",
  categoryId,
  categoryName,
  deleted: false,
});

const history: SpendHistory = {
  years: { earlier: 2025, later: 2026 },
  service: "ynab",
  groups: [
    { name: "Income", isIncome: true, categories: [{ id: "c-pay" }] },
    { name: "Everyday", categories: [{ id: "c-food", name: "Dining" }] },
  ],
  excludedNames: new Set(["Uncategorized"]),
  cached: {
    transactions: [
      tx("2025-01-10", -100, "c-food", "Dining"),
      tx("2025-03-10", -999, "c-food", "Dining"),
      tx("2026-01-10", -130, "c-food", "Dining"),
      tx("2026-02-10", 10, "c-food", "Dining"),
      tx("2026-02-11", -40, "c-hidden", "Old Hobby"),
    ],
    from: "2025-01-01",
    through: "2026-02-15",
  },
  older: null,
};

const budgets = (month: string, dining: number): MonthBudget => ({
  month,
  categories: [
    { id: "c-food", name: "Dining", groupName: "Everyday", budgeted: dining },
    { id: "c-gift", name: "Gifts", groupName: "Everyday", budgeted: 25.1 },
    { id: "c-idle", name: "Idle", groupName: "Everyday", budgeted: 0 },
    { id: "c-pay", name: "Pay", groupName: "Income", budgeted: 9000 },
    { id: "c-un", name: "Uncategorized", groupName: "", budgeted: 7 },
    { id: "c-card", name: "Card", groupName: "Card Payments", budgeted: 800 },
  ],
});
const MONTHS = [
  budgets("2025-01", 60),
  budgets("2025-02", 60),
  budgets("2026-01", 50.2),
  budgets("2026-02", 50.1),
  // Outside the months compared.
  budgets("2025-03", 5000),
];
const EXCLUDED = new Set(["Card Payments"]);

describe("budgetMonths", () => {
  it("asks for the months compared of both years, none for a year not held", () => {
    expect(budgetMonths(history)).toEqual({
      earlier: ["2025-01", "2025-02"],
      later: ["2026-01", "2026-02"],
    });
    const notSynced = { ...history, years: { earlier: 2026, later: 2027 } };
    expect(budgetMonths(notSynced)).toEqual({
      earlier: ["2026-01", "2026-02"],
      later: [],
    });
  });
});

describe("yearBudgetsOf", () => {
  it("sets each category's budgeted months beside what it spent in them", () => {
    const { years, notes } = yearBudgetsOf(
      history,
      { months: MONTHS },
      EXCLUDED,
    );
    expect(notes).toEqual([]);
    expect(years.earlier).toMatchObject({
      rows: [
        { label: "Dining", earlier: 120, later: 100, change: -20 },
        { label: "Gifts", earlier: 50.2, later: 0, change: -50.2 },
      ],
      total: { earlier: 170.2, later: 100, change: -70.2 },
    });
    // More spent than budgeted is above zero.
    expect(years.later!.rows[0]).toMatchObject({
      label: "Dining",
      earlier: 100.3,
      later: 120,
      change: 19.7,
    });
  });

  it("shows spending with no budget record as such, outside the total", () => {
    const { later } = yearBudgetsOf(
      history,
      { months: MONTHS },
      EXCLUDED,
    ).years;
    expect(later!.rows.find((r) => r.name === "c-hidden")).toMatchObject({
      label: "Old Hobby",
      earlier: null,
      later: 40,
      change: null,
    });
    expect(later!.total).toMatchObject({ earlier: 150.5, later: 120 });
  });

  it("tells two categories with one name apart by their groups, spent or only budgeted", () => {
    const months = MONTHS.map(({ month }) => ({
      month,
      categories: [
        { id: "c-food", name: "Dining", groupName: "Everyday", budgeted: 1 },
        { id: "c-trip", name: "Dining", groupName: "Travel", budgeted: 2 },
      ],
    }));
    const { earlier } = yearBudgetsOf(history, { months }, EXCLUDED).years;
    expect(earlier!.rows.map((r) => [r.label, r.earlier, r.later])).toEqual([
      ["Dining (Everyday)", 2, 100],
      ["Dining (Travel)", 4, 0],
    ]);
  });

  it("gives no amounts for a year missing a month, and names it", () => {
    const months = MONTHS.filter((m) => m.month !== "2025-02");
    const { years, notes } = yearBudgetsOf(history, { months }, EXCLUDED);
    expect(years.earlier).toBeNull();
    expect(years.later).not.toBeNull();
    expect(notes).toEqual([
      "No budgeted amounts for 2025: YNAB has no budget for some of the months compared.",
    ]);
  });

  it.each([
    ["failed", "YNAB didn't return them"],
    ["rateLimited", "YNAB is limiting requests"],
    ["reconnect", "YNAB needs reconnecting"],
  ] as const)("says why when the app %s", (failed, says) => {
    const { years, notes } = yearBudgetsOf(history, { failed }, EXCLUDED);
    expect(years).toEqual({ earlier: null, later: null });
    expect(notes).toEqual([expect.stringContaining(says)]);
  });
});
