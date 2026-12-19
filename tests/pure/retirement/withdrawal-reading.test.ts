/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import { describe, it, expect } from "vitest";
import type { ProjectionResult } from "@/lib/pure/engine/types/index";
import { yearOneWithdrawal } from "@/lib/pure/retirement/withdrawal-reading";

const result = (rows: object[]) =>
  ({
    projectionByYear: rows,
    sustainableWithdrawal: 40_000,
  }) as unknown as Parameters<typeof yearOneWithdrawal>[0] & ProjectionResult;

const working = { phase: "accumulation", year: 2026 };
const retired = (year: number, proRateFraction: number) => ({
  phase: "decumulation",
  year,
  proRateFraction,
  priceLevel: 1.03 ** (year - 2026),
});

describe("yearOneWithdrawal", () => {
  it("reads the first year that spends, in that row's own dollars", () => {
    // Retiring in December 2027 spends nothing that year: 2028 is year 1.
    const answer = yearOneWithdrawal(
      result([working, retired(2027, 0), retired(2028, 1)]),
    );
    expect(answer).toMatchObject({ year: 2028, nominal: 40_000 });
    expect(answer?.today).toBeCloseTo(40_000 / 1.03 ** 2, 2);
  });

  it("has no answer when no year spends", () => {
    expect(yearOneWithdrawal(result([working]))).toBeNull();
  });
});
