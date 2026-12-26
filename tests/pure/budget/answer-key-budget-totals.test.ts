/**
 * Answer key, HH-27: a Budget Profile's yearly total.
 *
 * The rules, and where they come from:
 * - One total, `computeBudgetAnnualTotal`, sums a profile's items. A
 *   weighted profile weighs every column by its months (DESIGN § Relocation
 *   Calculator, a scenario's spending).
 * - A profile with no month weights is one column all year: that column's
 *   monthly sum × 12. The active column picks it (RULES § The Holistic Rule,
 *   rule 2).
 *
 * Every figure is invented, and every expected value is worked by hand.
 */
import { describe, it } from "vitest";
import { computeBudgetAnnualTotal } from "@/lib/pure/budget/annual-total";
import { cents } from "../../fixtures/answer-key";

/** Two items over two columns, monthly: Lean 3,000 + 500, Full 4,000 + 250. */
const ITEMS = [{ amounts: [3_000, 4_000] }, { amounts: [500, 250] }];
const LABELS = ["Lean", "Full"];

describe("answer key: a Budget Profile's yearly total (HH-27)", () => {
  // Full: (4,000 + 250) × 12 = 51,000. Lean: (3,000 + 500) × 12 = 42,000.
  it("budget/HH27-column [HH-27] one column all year: Full 4,250 × 12 = 51,000, Lean 3,500 × 12 = 42,000", () => {
    const profile = { columnLabels: LABELS, columnMonths: null };
    cents(
      {
        full: computeBudgetAnnualTotal(ITEMS, 1, profile),
        lean: computeBudgetAnnualTotal(ITEMS, 0, profile),
      },
      { full: 51_000, lean: 42_000 },
    );
  });

  // Lean 9 months, Full 3: 3,500 × 9 + 4,250 × 3 = 31,500 + 12,750 =
  // 44,250, whichever column is active.
  it("budget/HH27-weighted [HH-27] a weighted profile: 3,500 × 9 + 4,250 × 3 = 44,250, whatever the active column", () => {
    const profile = { columnLabels: LABELS, columnMonths: [9, 3] };
    cents(
      {
        lean: computeBudgetAnnualTotal(ITEMS, 0, profile),
        full: computeBudgetAnnualTotal(ITEMS, 1, profile),
      },
      { lean: 44_250, full: 44_250 },
    );
  });

  // An empty month list names no weights: one column, Full's 51,000.
  it("budget/HH27-no-weights [HH-27] an empty month list is one column all year: 51,000", () => {
    cents(
      computeBudgetAnnualTotal(ITEMS, 1, {
        columnLabels: LABELS,
        columnMonths: [],
      }),
      51_000,
    );
  });
});
