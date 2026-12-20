import { describe, expect, it } from "vitest";
import { purchasesOfMove } from "@/lib/pure/retirement/relocation-move-purchases";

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
