/**
 * Two years' spending side by side: counted as the Expenses page's comparison counts it, over the
 * same whole months of both years. A year the budget app doesn't hold is null, never $0.
 */
import { describe, expect, it } from "vitest";
import { comparisonPeriods } from "@/lib/pure/budget/comparison-periods";
import { expensesComparisonReadingOf } from "@/lib/pure/budget/expenses-comparison";
import type { PayeeTransaction } from "@/lib/pure/budget/merchant-spend";
import type { SpendHistory } from "@/lib/pure/budget/spend-window";
import { noYearSpending, yearSpendingOf } from "@/lib/pure/budget/year-spend";

const tx = (
  date: string,
  amount: number,
  over: Partial<PayeeTransaction> = {},
): PayeeTransaction => ({
  date,
  amount,
  payeeName: "Corner Cafe",
  categoryId: "c-food",
  categoryName: "Dining",
  deleted: false,
  ...over,
});
const PAY = { categoryId: "c-pay", categoryName: "Pay" };
const INVEST = { categoryId: "c-invest", categoryName: "Investing" };

const groups = [
  {
    name: "Everyday",
    categories: [
      { id: "c-food", name: "Dining" },
      { id: "c-invest", name: "Investing" },
    ],
  },
  {
    name: "Income",
    isIncome: true,
    categories: [{ id: "c-pay", name: "Pay" }],
  },
];

const TWO_YEARS = [
  tx("2025-01-10", -100),
  tx("2025-08-10", -300),
  tx("2025-02-01", -200, INVEST),
  tx("2026-01-10", -150),
  tx("2026-03-02", 20),
  tx("2026-03-03", -500, INVEST),
  tx("2026-01-31", 9000, PAY),
  tx("2026-02-02", -999, { deleted: true }),
];

const history = (over: Partial<SpendHistory> = {}): SpendHistory => ({
  years: { earlier: 2025, later: 2026 },
  service: "ynab",
  groups,
  excludedNames: new Set(),
  cached: {
    transactions: TWO_YEARS,
    from: "2025-01-01",
    through: "2026-12-31",
  },
  older: null,
  ...over,
});
const synced = (through: SpendHistory["cached"]["through"]) => ({
  cached: { transactions: TWO_YEARS, from: "2025-01-01" as const, through },
});
const amounts = (h: SpendHistory) => {
  const { categories, total } = yearSpendingOf(h, 2026).spending!;
  return [...categories, total].map((r) => [r.label, r.earlier, r.later]);
};

describe("yearSpendingOf", () => {
  it("sets each category's two years side by side, refunds netted and income left out", () => {
    const { spending, status } = yearSpendingOf(history(), 2026);
    expect(status).toBe("compared");
    expect(spending!.columns).toEqual({
      earlier: "2025",
      later: "2026 so far",
    });
    expect(spending!.categories).toEqual([
      {
        name: "c-invest",
        label: "Investing",
        earlier: 200,
        later: 500,
        change: 300,
        changePercent: 1.5,
      },
      {
        name: "c-food",
        label: "Dining",
        earlier: 400,
        later: 130,
        change: -270,
        changePercent: -0.675,
      },
    ]);
    expect(spending!.total).toMatchObject({
      earlier: 600,
      later: 630,
      change: 30,
      changePercent: 0.05,
    });
  });

  it("counts the same whole months of both years when the later is in progress", () => {
    const h = history(synced("2026-03-15"));
    expect(yearSpendingOf(h, 2026).spending!.columns).toEqual({
      earlier: "2025, Jan–Mar",
      later: "2026 so far, Jan–Mar",
    });
    // August 2025 is left out.
    expect(amounts(h)).toEqual([
      ["Investing", 200, 500],
      ["Dining", 100, 130],
      ["Total", 300, 630],
    ]);
  });

  it("agrees with the Expenses page's year to date, to the cent", () => {
    const h = history(synced("2026-03-15"));
    const expenses = expensesComparisonReadingOf({
      service: "ynab",
      periods: comparisonPeriods("ytd", "2026-03-15"),
      groups,
      excludedNames: new Set(),
      cached: h.cached,
    });
    const { categories, total } = yearSpendingOf(h, 2026).spending!;
    expect(
      categories.map((c) => [c.name, c.later, c.earlier, c.change]),
    ).toEqual(
      expenses.categories.map((c) => [
        c.id,
        c.spent,
        c.spentBefore,
        c.spentMore,
      ]),
    );
    expect([total.later, total.earlier]).toEqual([
      expenses.total!.spent,
      expenses.total!.spentBefore,
    ]);
  });

  it("reads an older year from the transactions fetched for it, none counted twice", () => {
    const h = history({
      years: { earlier: 2024, later: 2025 },
      older: { transactions: [tx("2024-01-05", -80), ...TWO_YEARS] },
    });
    expect(amounts(h)).toEqual([
      ["Dining", 80, 400],
      ["Investing", 0, 200],
      ["Total", 80, 600],
    ]);
  });

  it.each([
    [
      "the app failed to answer",
      { failed: "failed" as const },
      "No spending for 2024: YNAB didn't return that year's transactions.",
    ],
    [
      "its history starts later",
      { transactions: TWO_YEARS },
      "No spending for 2024: YNAB has no transactions for those months.",
    ],
  ])("shows a year as missing when %s, never $0", (_, older, note) => {
    const reading = yearSpendingOf(
      history({ years: { earlier: 2024, later: 2025 }, older }),
      2026,
    );
    expect(reading.spending!.columns.earlier).toBe("2024 (no data)");
    expect(reading.spending!.total).toMatchObject({
      earlier: null,
      later: 600,
      change: null,
      changePercent: null,
    });
    expect(reading.notes).toContain(note);
  });

  it("shows a year that began after the last sync as missing, the other whole", () => {
    const reading = yearSpendingOf(history(synced("2025-12-30")), 2026);
    expect(reading.spending!.columns).toEqual({
      earlier: "2025",
      later: "2026 (no data)",
    });
    // Ordered by the year it has.
    expect(amounts(history(synced("2025-12-30")))).toEqual([
      ["Dining", 400, null],
      ["Investing", 200, null],
      ["Total", 600, null],
    ]);
  });

  it("counts both years from the first whole month the app has", () => {
    const reading = yearSpendingOf(
      history({
        years: { earlier: 2024, later: 2025 },
        older: { transactions: [tx("2024-04-03", -80), tx("2024-05-01", -50)] },
      }),
      2026,
    );
    expect(reading.spending!.columns).toEqual({
      earlier: "2024, May–Dec",
      later: "2025, May–Dec",
    });
    // Only August 2025's $300 falls in those months.
    expect(reading.spending!.total).toMatchObject({
      earlier: 50,
      later: 300,
      change: 250,
    });
    expect(reading.notes.join(" ")).toContain("starts on 2024-04-03");
  });

  it("shows a first year alone from the month its spending starts", () => {
    const reading = yearSpendingOf(
      history({
        cached: {
          transactions: [tx("2026-03-03", -70)],
          from: "2025-01-01",
          through: "2026-03-15",
        },
      }),
      2026,
    );
    expect(reading.spending!.columns).toEqual({
      earlier: "2025 (no data)",
      later: "2026 so far, Mar",
    });
    expect(reading.spending!.total).toMatchObject({ earlier: null, later: 70 });
  });

  it("doesn't take an uncategorized or income entry as the start of spending", () => {
    const reading = yearSpendingOf(
      history({
        years: { earlier: 2024, later: 2025 },
        older: {
          transactions: [
            tx("2024-01-02", 5000, { categoryId: null, categoryName: null }),
            tx("2024-02-02", 5000, PAY),
          ],
        },
      }),
      2026,
    );
    expect(reading.spending!.columns.earlier).toBe("2024 (no data)");
    expect(reading.spending!.total.earlier).toBeNull();
  });

  it("says the synced month counts only the days up to the sync", () => {
    expect(
      yearSpendingOf(history(synced("2026-03-15")), 2026).notes[0],
    ).toContain(
      "last synced on 2026-03-15, so that month counts only the days",
    );
  });

  it("leaves out an entry dated after the sync, in the synced month", () => {
    const h = history(synced("2026-03-02"));
    // The $500 of March 3 is after the sync.
    expect(yearSpendingOf(h, 2026).spending!.total.later).toBe(130);
  });

  it("has nothing for a year whose first transaction follows the months compared", () => {
    const { spending } = yearSpendingOf(
      history({
        years: { earlier: 2024, later: 2026 },
        ...synced("2026-03-15"),
        older: { transactions: [tx("2024-11-03", -80)] },
      }),
      2026,
    );
    expect(spending!.columns.earlier).toBe("2024 (no data)");
    expect(spending!.total.earlier).toBeNull();
  });

  it("says why when neither year has spending", () => {
    const reading = yearSpendingOf(
      history({
        years: { earlier: 2022, later: 2023 },
        older: { failed: "rateLimited" },
      }),
      2026,
    );
    expect(reading).toMatchObject({ status: "noYear", spending: null });
    expect(reading.notes).toHaveLength(2);
  });
});

describe("noYearSpending", () => {
  it("tells no budget app from one not synced yet", () => {
    expect(noYearSpending(null).status).toBe("noBudgetApp");
    expect(noYearSpending("actual")).toMatchObject({
      status: "notSynced",
      sentence: expect.stringContaining("Actual Budget hasn't synced yet"),
      spending: null,
    });
  });
});
