import { describe, expect, it } from "vitest";
import { medicareShareOfYear } from "@/lib/pure/household/medicare";

describe("medicareShareOfYear: from the month someone turns 65", () => {
  it.each([
    // Born June 1961: 65 in June 2026, so June–December.
    [6, 2025, 0],
    [6, 2026, 7 / 12],
    [6, 2027, 1],
    [1, 2026, 1],
    [12, 2026, 1 / 12],
  ])("born in month %i of 1961, %i: %d", (birthMonth, year, share) => {
    expect(medicareShareOfYear({ birthYear: 1961, birthMonth }, year)).toBe(
      share,
    );
  });
});
