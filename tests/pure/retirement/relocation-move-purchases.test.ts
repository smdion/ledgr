import { describe, expect, it } from "vitest";
import {
  purchasesOfMove,
  skippedPurchaseReasons,
} from "@/lib/pure/retirement/relocation-move-purchases";

describe("purchasesOfMove", () => {
  const dated = [2024, 2026, 2029, 2030, 2041].map((purchaseYear) => ({
    purchaseYear,
  }));
  const years = (moveYear: number) =>
    purchasesOfMove(dated, moveYear, 2026).map((p) => p.purchaseYear);

  it("keeps what is owned before year 0 and what is bought from the move year on", () => {
    expect(years(2030)).toEqual([2024, 2030, 2041]);
  });

  it("a move by year 0 makes every purchase", () => {
    expect(years(2026)).toEqual([2024, 2026, 2029, 2030, 2041]);
    expect(years(2023)).toEqual([2024, 2026, 2029, 2030, 2041]);
  });
});

describe("skippedPurchaseReasons", () => {
  const owned = { name: "Old car", purchaseYear: 2024 };
  const home = { name: "Lake house", purchaseYear: 2029 };
  const boat = { name: "Boat", purchaseYear: 2033 };
  const skipped = (...moveYears: (number | null)[]) =>
    skippedPurchaseReasons([owned, home, boat], moveYears, 2026);
  const before = (p: typeof home, moveYear: number) => ({
    kind: "large-purchase-before-move",
    name: p.name,
    year: p.purchaseYear,
    moveYear,
  });

  it("names each purchase a move skips, for each move year", () => {
    expect(skipped(2035, 2030)).toEqual([
      before(home, 2035),
      before(boat, 2035),
      before(home, 2030),
    ]);
  });

  it("says one move year once, and nothing for a move that skips nothing or no move", () => {
    expect(skipped(2030, 2030)).toEqual([before(home, 2030)]);
    expect(skipped(2029, 2026, null)).toEqual([]);
  });
});
