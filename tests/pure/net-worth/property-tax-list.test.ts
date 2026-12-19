/**
 * The property tax list: stored rows, plus a year-end history figure for each
 * year that has no stored row. A stored year hides only its own history year.
 */
import { describe, it, expect } from "vitest";
import { withHistoryYears } from "@/lib/pure/net-worth/property-tax-list";

const history = (year: number, taxAmount: number) => ({
  id: null,
  year,
  taxAmount,
});

describe("withHistoryYears", () => {
  it("keeps every history year when nothing is stored", () => {
    expect(
      withHistoryYears([], [history(2020, 3200), history(2019, 3100)]),
    ).toEqual([history(2020, 3200), history(2019, 3100)]);
  });

  it("a stored year hides its own history year and no other, newest first", () => {
    const stored = [{ id: 7, year: 2020, taxAmount: 3300 }];
    expect(
      withHistoryYears(stored, [
        history(2021, 3400),
        history(2020, 3200),
        history(2019, 3100),
      ]),
    ).toEqual([history(2021, 3400), stored[0], history(2019, 3100)]);
  });
});
