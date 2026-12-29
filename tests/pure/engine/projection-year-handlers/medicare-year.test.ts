/** A retirement year's retired months on Medicare, for someone who
 *  turns 65 in June 2026 (Medicare June–December, 7 months). */
import { describe, expect, it } from "vitest";
import { retiredMedicareShare } from "@/lib/pure/engine/projection-year-handlers/medicare-year";

const born = (birthYear: number) => ({
  personId: 1,
  birthYear,
  birthMonth: 6,
  medicarePartD: true,
});
const retired = (months: number) => ({
  year: 2026,
  spendingShare: months / 12,
});

describe("retiredMedicareShare", () => {
  it.each([
    [12, 7],
    [7, 7],
    [4, 4],
    [0, 0],
  ])("%i retired months: %i of them on Medicare", (months, both) => {
    expect(retiredMedicareShare(born(1961), retired(months))).toBe(both / 12);
  });
});
