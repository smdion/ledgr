/**
 * useProjectedFiYear grows the FI number from the date its dollars are in
 * (the summary request's as-of date), never from the browser's clock or the
 * projection's first row (a selected snapshot's year), as the Milestones FI
 * milestone does (RULES § Code standards 9).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useProjectedFiYear } from "@/lib/hooks/use-dashboard-projection";
import { resetTrpcMock, setQuery } from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({ input: {}, ready: true, gate: null }),
}));

const row = (year: number, allAccountsBalance: number) => ({
  year,
  age: year - 1990,
  phase: "accumulation" as const,
  allAccountsBalance,
});

/** A projection run from a 2025 snapshot, at 10% inflation. From the end of
 *  2026, $100,000 is $110,000 at 2027's close; from the end of 2025 it would
 *  be $121,000. 2025's row meets the target, and is before the as-of year. */
const ROWS = [
  row(2025, 105_000),
  row(2026, 95_000),
  row(2027, 115_000),
  row(2028, 140_000),
];

beforeEach(() => {
  resetTrpcMock();
  setQuery("projection.computeProjection", {
    result: { projectionByYear: ROWS },
    settings: { annualInflation: "0.10" },
  });
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useProjectedFiYear", () => {
  // The Milestones FI milestone passes the same date (milestone-inputs.ts).
  it("dates the FI number by the target's year, not the snapshot's or the clock's", () => {
    vi.setSystemTime(new Date(2031, 6, 1));
    const asOf = { year: 2026, yearShareLeft: 0 };
    const { result } = renderHook(() => useProjectedFiYear(100_000, 0, asOf));
    expect(result.current.fi).toEqual({ year: 2027, age: 37 });
  });

  it("grows the FI number to the December its balance is measured in", () => {
    // From January 1 2026, December 31 2027 is two years on: $121,000, above $115,000.
    const asOf = { year: 2026, yearShareLeft: 1 };
    const { result } = renderHook(() => useProjectedFiYear(100_000, 0, asOf));
    expect(result.current.fi).toEqual({ year: 2028, age: 38 });
  });

  it("names what the projection waits for when it can't run", () => {
    setQuery("projection.computeProjection", {
      result: null,
      notConfigured: "no_growth_choice",
    });
    const asOf = { year: 2026, yearShareLeft: 0 };
    const { result } = renderHook(() => useProjectedFiYear(100_000, 0, asOf));
    expect(result.current).toMatchObject({
      hasProjection: false,
      notConfigured: "no_growth_choice",
    });
  });
});
