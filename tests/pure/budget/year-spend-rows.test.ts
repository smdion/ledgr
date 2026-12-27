/**
 * Two years' spending by month, by merchant and by what changed most. Each counts the lines and
 * days the category table counts, so the months add up to its total.
 */
import { describe, expect, it } from "vitest";
import type { PayeeTransaction } from "@/lib/pure/budget/merchant-spend";
import {
  biggestMovers,
  merchantRows,
  monthRows,
  spendIn,
  spendRow,
} from "@/lib/pure/budget/year-spend-rows";
import { compareMoney } from "@/lib/pure/net-worth/year-compare";

const tx = (
  date: string,
  amount: number,
  payeeName: string | null = "Corner Cafe",
  over: Partial<PayeeTransaction> = {},
): PayeeTransaction => ({
  date,
  amount,
  payeeName,
  categoryId: "c-food",
  categoryName: "Dining",
  deleted: false,
  ...over,
});
const PAY = { categoryId: "c-pay", categoryName: "Pay" };
const groups = [
  { name: "Income", isIncome: true, categories: [{ id: "c-pay" }] },
];

const JAN_FEB = { from: 1, to: 2 };
type Counted = Parameters<typeof monthRows>[0];
const counted = (
  read: PayeeTransaction[],
  over: Partial<Counted> = {},
): Counted => ({
  read,
  years: { earlier: 2025, later: 2026 },
  months: { earlier: JAN_FEB, later: JAN_FEB },
  groups,
  excludedNames: new Set(),
  ...over,
});
const amounts = (rows: ReturnType<typeof monthRows>) =>
  rows.map((r) => [r.label, r.earlier, r.later, r.change]);

describe("monthRows", () => {
  const read = [
    tx("2025-01-31", -10.1),
    tx("2025-02-01", -20.2),
    tx("2025-03-01", -999),
    tx("2026-02-28", -50.5),
    tx("2026-02-10", 5),
    tx("2026-01-15", 4000, "Employer", PAY),
  ];

  it("gives each month compared, a held month with no spending as $0", () => {
    expect(amounts(monthRows(counted(read)))).toEqual([
      ["Jan", 10.1, 0, -10.1],
      ["Feb", 20.2, 45.5, 25.3],
    ]);
  });

  it("adds up to the total", () => {
    const c = counted(read);
    const total = spendRow(c, "total", "Total", spendIn(c).total);
    expect([total.earlier, total.later]).toEqual([30.3, 45.5]);
  });

  it("shows a year not held as missing in every month", () => {
    const months = { earlier: null, later: JAN_FEB };
    expect(amounts(monthRows(counted(read, { months })))).toEqual([
      ["Jan", null, 0, null],
      ["Feb", null, 45.5, null],
    ]);
  });
});

describe("merchantRows", () => {
  it("nets refunds per payee, one row however it is spelled, under the latest spelling", () => {
    const rows = merchantRows(
      counted([
        tx("2026-01-05", -30, "Corner Cafe"),
        tx("2025-01-05", -20, "CORNER-CAFE"),
        tx("2026-02-05", 10, "Corner  Cafe"),
        tx("2025-02-05", -100, "Garden Store"),
      ]),
    );
    expect(amounts(rows)).toEqual([
      ["Garden Store", 100, 0, -100],
      ["Corner  Cafe", 20, 20, 0],
    ]);
  });

  it("counts a split's spending parts only, and leaves out income, no payee and other months", () => {
    const part = (amount: number, categoryId: string | null) => ({
      amount,
      categoryId,
      categoryName: null,
    });
    const rows = merchantRows(
      counted([
        tx("2026-01-05", -90, "Big Store", {
          subtransactions: [part(-60, "c-food"), part(-30, null)],
        }),
        tx("2026-01-06", 4000, "Employer", PAY),
        tx("2026-01-07", -500, null),
        tx("2026-03-07", -500, "Later Store"),
        tx("2026-01-08", 25, "Refund Only"),
      ]),
    );
    expect(amounts(rows)).toEqual([["Big Store", 0, 60, 60]]);
  });

  it("shows the ten with the most spent in either year", () => {
    const read = Array.from({ length: 12 }, (_, i) =>
      tx(i % 2 ? "2025-01-05" : "2026-01-05", -(i + 1), `Shop ${i + 1}`),
    );
    const rows = merchantRows(counted(read));
    expect(rows).toHaveLength(10);
    expect(rows[0]).toMatchObject({ label: "Shop 12", earlier: 12, later: 0 });
    expect(rows[9]!.label).toBe("Shop 3");
  });
});

describe("biggestMovers", () => {
  it("gives the five largest changes, up or down, and none that can't be worked out", () => {
    const change = (label: string, earlier: number | null, later: number) =>
      compareMoney(label, label, { earlier, later });
    const rows = [
      change("same", 10, 10),
      change("missing", null, 900),
      change("up 5", 0, 5),
      change("down 50", 60, 10),
      change("up 20", 10, 30),
      change("up 1", 1, 2),
      change("down 3", 4, 1),
      change("up 9", 1, 10),
    ];
    expect(biggestMovers(rows).map((r) => r.label)).toEqual([
      "down 50",
      "up 20",
      "up 9",
      "up 5",
      "down 3",
    ]);
  });
});
