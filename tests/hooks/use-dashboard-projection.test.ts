/**
 * useProjectedFiYear grows the FI number from the year its dollars are in
 * (the summary request's as-of year), never from the browser's clock or the
 * projection's first row (a selected snapshot's year), as the Milestones FI
 * milestone does (RULES § Time Resolution).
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

/** A projection run from a 2025 snapshot, at 10% inflation. $100,000 in
 *  2026 dollars is $110,000 in 2027; in 2025 dollars it would be $121,000. */
const ROWS = [row(2025, 90_000), row(2026, 105_000), row(2027, 115_000)];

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
  // The Milestones FI milestone passes the same year (milestone-inputs.ts).
  it("dates the FI number by the target's year, not the snapshot's or the clock's", () => {
    vi.setSystemTime(new Date(2031, 6, 1));
    const { result } = renderHook(() => useProjectedFiYear(100_000, 0, 2026));
    expect(result.current.fi).toEqual({ year: 2027, age: 37 });
  });

  it("holds a stored rate past the engine's bound, as the engine does", () => {
    // 30% is held at 20%: $100,000 in 2026 is $120,000 in 2027.
    setQuery("projection.computeProjection", {
      result: { projectionByYear: [row(2026, 0), row(2027, 125_000)] },
      settings: { annualInflation: "0.30" },
    });
    const { result } = renderHook(() => useProjectedFiYear(100_000, 0, 2026));
    expect(result.current.fi).toEqual({ year: 2027, age: 37 });
  });
});
