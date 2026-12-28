import { describe, expect, it } from "vitest";
import { firstBreakEvenYear } from "@/lib/pure/retirement/conversion-break-even";

const row = (year: number, valueWith: number, valueWithout: number) => ({
  year,
  valueWith,
  valueWithout,
});

describe("firstBreakEvenYear", () => {
  it("is the first year the plan's after-tax value passes none's by more than $50", () => {
    // Converting costs value up front; the smaller later tax catches up in 2031.
    expect(
      firstBreakEvenYear([
        row(2029, 490_000, 500_000),
        row(2030, 505_000, 505_040),
        row(2031, 512_000, 510_000),
        row(2032, 520_000, 515_000),
      ]),
    ).toBe(2031);
  });

  it("is null when the plan never passes by more than $50, a tie included", () => {
    expect(
      firstBreakEvenYear([
        row(2029, 490_000, 500_000),
        row(2030, 512_040, 512_000),
      ]),
    ).toBeNull();
    expect(firstBreakEvenYear([])).toBeNull();
  });
});
