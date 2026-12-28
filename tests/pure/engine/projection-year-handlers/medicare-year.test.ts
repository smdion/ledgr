/** A retirement year's retired months on Medicare, and those before it, for
 *  someone who turns 65 in June 2026 (Medicare June–December, 7 months). */
import { describe, expect, it } from "vitest";
import {
  retiredBeforeMedicare,
  retiredMedicareShare,
} from "@/lib/pure/engine/projection-year-handlers/medicare-year";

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

describe("retiredBeforeMedicare", () => {
  const split = (months: number) => ({ ...retired(months), workMonths: {} });

  it("an earner leaves work in the year: its retired months are the last ones", () => {
    expect(retiredBeforeMedicare([born(1961)], split(8))).toBe(true);
    expect(retiredBeforeMedicare([born(1961)], split(7))).toBe(false);
    expect(retiredBeforeMedicare([born(1970)], split(0))).toBe(false);
  });

  it("no earner leaves work in it: every month of the year is retired", () => {
    expect(retiredBeforeMedicare([born(1961)], retired(6))).toBe(true);
    expect(retiredBeforeMedicare([born(1960)], retired(6))).toBe(false);
  });

  it("one person with such a month is enough", () => {
    expect(retiredBeforeMedicare([born(1960), born(1970)], retired(12))).toBe(
      true,
    );
  });
});
