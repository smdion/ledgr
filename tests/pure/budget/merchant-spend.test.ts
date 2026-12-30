/**
 * Spending at one merchant: matched inside payee names, counted as the Expenses comparison
 * counts spending, per calendar year; the reading says how far back it looked.
 */
import { describe, it, expect } from "vitest";
import {
  earlierSearchYears,
  oldestSearchYear,
  merchantKey,
  merchantSearchable,
  merchantSpend,
  merchantSpendingReadingOf,
} from "@/lib/pure/budget/merchant-spend";
import type { BudgetTransaction } from "@/lib/budget-api/types";

function tx(
  over: Partial<BudgetTransaction> & Pick<BudgetTransaction, "amount">,
): BudgetTransaction {
  return {
    id: "t",
    accountId: "a1",
    accountName: "Checking",
    date: "2026-05-10",
    payeeName: "Corner Cafe #12",
    categoryId: "c-food",
    categoryName: "Dining",
    memo: null,
    cleared: true,
    approved: true,
    deleted: false,
    ...over,
  };
}

const groups = [
  { name: "Everyday", categories: [{ id: "c-food", name: "Dining" }] },
  {
    name: "Income",
    isIncome: true,
    categories: [{ id: "c-pay", name: "Pay" }],
  },
];
const none = new Set<string>();

describe("merchantKey", () => {
  it("keeps letters and digits only, in lower case", () => {
    expect(merchantKey("Corner-Café #12")).toBe("cornercafé12");
  });
});

describe("merchantSearchable", () => {
  it("needs two letters or digits, spaces and punctuation aside", () => {
    expect(merchantSearchable("a1")).toBe(true);
    expect(merchantSearchable(" a- ")).toBe(false);
    expect(merchantSearchable("--")).toBe(false);
  });
});

describe("earlierSearchYears", () => {
  it("lists the years before the synced ones, down to the lookback cap", () => {
    const years = earlierSearchYears(2026);
    expect(years[0]).toBe(2024);
    expect(years.at(-1)).toBe(oldestSearchYear(2026));
    expect(oldestSearchYear(2026)).toBe(2017);
    expect(years).toHaveLength(8);
  });
});

describe("merchantSpend", () => {
  it("sums purchases less refunds per year, matching inside the payee name", () => {
    const found = merchantSpend(
      [
        tx({ amount: -12.5 }),
        tx({ amount: -7.25, date: "2026-06-01", payeeName: "CORNER CAFE" }),
        tx({ amount: 4, date: "2026-06-02" }),
        tx({ amount: -30, date: "2025-03-03" }),
        tx({ amount: -99, payeeName: "Hardware Barn" }),
      ],
      "corner cafe",
      [2025, 2026],
      groups,
      none,
    );
    expect(found).toEqual([
      { year: 2026, spent: 15.75, count: 3 },
      { year: 2025, spent: 30, count: 1 },
    ]);
  });

  it("leaves out what the comparison leaves out: transfers, income, excluded names, deleted", () => {
    const found = merchantSpend(
      [
        tx({ amount: -10, categoryId: null, categoryName: null }),
        tx({ amount: 50, categoryId: "c-pay", categoryName: "Pay" }),
        tx({ amount: -5, categoryId: "c-x", categoryName: "Uncategorized" }),
        tx({ amount: -8, deleted: true }),
        tx({ amount: -3 }),
      ],
      "corner",
      [2026],
      groups,
      new Set(["Uncategorized"]),
    );
    expect(found).toEqual([{ year: 2026, spent: 3, count: 1 }]);
  });

  it("counts a split by its spending parts, once", () => {
    const found = merchantSpend(
      [
        tx({
          amount: -20,
          categoryId: null,
          categoryName: "Split",
          subtransactions: [
            {
              categoryId: "c-food",
              categoryName: "Dining",
              amount: -15,
              memo: null,
            },
            { categoryId: null, categoryName: null, amount: -5, memo: null },
          ],
        }),
      ],
      "corner",
      [2026],
      groups,
      none,
    );
    expect(found).toEqual([{ year: 2026, spent: 15, count: 1 }]);
  });

  it("finds nothing for a search with no letters or digits", () => {
    const found = merchantSpend(
      [tx({ amount: -1 })],
      "--",
      [2026],
      groups,
      none,
    );
    expect(found).toEqual([{ year: 2026, spent: 0, count: 0 }]);
  });
});

describe("merchantSpendingReadingOf", () => {
  const cached = {
    transactions: [
      tx({ amount: -12 }),
      tx({ amount: -6, date: "2025-02-02" }),
      tx({ amount: -70, date: "2026-12-20" }),
    ],
    from: "2025-01-01" as const,
    through: "2026-12-10" as const,
  };
  const base = {
    search: "corner",
    service: "ynab" as const,
    groups,
    excludedNames: none,
  };

  it("says when no budget app is connected, or it hasn't synced", () => {
    expect(merchantSpendingReadingOf({ service: null })).toMatchObject({
      leads: "none",
      verdict: { kind: "noBudgetApp" },
      years: [],
    });
    expect(
      merchantSpendingReadingOf({ service: "actual", cached: null }).sentence,
    ).toContain("Actual Budget hasn't synced");
  });

  it("searches the synced years through the sync day and says how far back it looked", () => {
    const reading = merchantSpendingReadingOf({ ...base, cached, older: null });
    expect(reading).toMatchObject({
      leads: "cached",
      verdict: { kind: "found" },
      from: "2025-01-01",
      through: "2026-12-10",
      years: [
        { year: 2026, spent: 12, count: 1, source: "cached" },
        { year: 2025, spent: 6, count: 1, source: "cached" },
      ],
    });
    expect(reading.sentence).toBe(
      "Found 2 transactions at the merchant searched, in YNAB from 2025-01-01 through 2026-12-10.",
    );
  });

  it("adds fetched older years, reading none of their days the cache covers", () => {
    const older = {
      from: "2023-01-01" as const,
      transactions: [
        tx({ amount: -40, date: "2023-07-07" }),
        tx({ amount: -1000, date: "2025-02-02" }),
      ],
    };
    const reading = merchantSpendingReadingOf({ ...base, cached, older });
    expect(reading.leads).toBe("fetched");
    expect(reading.from).toBe("2023-01-01");
    expect(reading.years).toEqual([
      { year: 2026, spent: 12, count: 1, source: "cached" },
      { year: 2025, spent: 6, count: 1, source: "cached" },
      { year: 2024, spent: 0, count: 0, source: "fetched" },
      { year: 2023, spent: 40, count: 1, source: "fetched" },
    ]);
  });

  it("says the app didn't return older years, and answers from the synced ones", () => {
    const reading = merchantSpendingReadingOf({
      ...base,
      search: "nowhere",
      cached,
      older: { failed: "failed" },
    });
    expect(reading).toMatchObject({
      leads: "cached",
      verdict: { kind: "noneFound" },
      olderFailed: "failed",
      from: "2025-01-01",
    });
    expect(reading.sentence).toBe(
      "No spending at the merchant searched, in YNAB from 2025-01-01 through 2026-12-10. YNAB didn't return earlier years, so they weren't searched.",
    );
  });

  it("reads a year before the app's first transaction as missing, never $0", () => {
    const older = {
      from: "2021-01-01" as const,
      transactions: [tx({ amount: -40, date: "2023-07-07" })],
    };
    const reading = merchantSpendingReadingOf({ ...base, cached, older });
    expect(reading.historyFrom).toBe("2023-07-07");
    expect(reading.years.map((y) => [y.year, y.spent, y.count])).toEqual([
      [2026, 12, 1],
      [2025, 6, 1],
      [2024, 0, 0],
      [2023, 40, 1],
      [2022, null, null],
      [2021, null, null],
    ]);
    expect(reading.sentence).toContain("history starts 2023-07-07");
  });

  it.each([
    ["no transaction", []],
    ["only a tracking account's", [tx({ amount: 900, categoryId: null })]],
  ])("reads every year as missing when the app holds %s", (_, transactions) => {
    const reading = merchantSpendingReadingOf({
      ...base,
      cached: { transactions, from: "2025-01-01", through: "2026-12-10" },
      older: null,
    });
    expect(reading.years.every((y) => y.spent === null)).toBe(true);
    expect(reading.sentence).toContain("holds no spending in these years");
  });
});
