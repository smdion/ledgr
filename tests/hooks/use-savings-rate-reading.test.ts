/**
 * useSavingsRateReading refreshes the reading after any edit that refreshes the reads it is
 * built from (the contribution summary, the app settings), and not on their first load.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHookWithApp } from "../helpers/render-with-app";
import { useSavingsRateReading } from "@/lib/hooks/use-savings-rate-reading";
import {
  resetTrpcMock,
  setQuery,
  setQueryState,
  utilsCalls,
} from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: "projected" as const }),
}));
vi.mock("@/lib/hooks/use-contribution-summary-input", () => ({
  useContributionSummaryInput: () => ({}),
}));

const READING = "projection.readings.getSavingsRate.invalidate";
const SUMMARY = "contribution.computeSummary";
const SETTINGS = "settings.appSettings.list";

beforeEach(() => {
  resetTrpcMock();
  setQuery(SETTINGS, []);
});

describe("useSavingsRateReading", () => {
  it("doesn't refresh on the first load of its reads", () => {
    setQueryState(SUMMARY, { dataUpdatedAt: 0 });
    setQueryState(SETTINGS, { dataUpdatedAt: 0 });
    const { rerender } = renderHookWithApp(() => useSavingsRateReading(), {
      role: "viewer",
    });
    setQueryState(SUMMARY, { dataUpdatedAt: 100 });
    setQueryState(SETTINGS, { dataUpdatedAt: 100 });
    rerender();
    expect(utilsCalls(READING)).toHaveLength(0);
  });

  it.each([SUMMARY, SETTINGS] as const)(
    "refreshes the reading once %s brings new data",
    (path) => {
      setQueryState(SUMMARY, { dataUpdatedAt: 100 });
      setQueryState(SETTINGS, { dataUpdatedAt: 100 });
      const { rerender } = renderHookWithApp(() => useSavingsRateReading(), {
        role: "viewer",
      });
      expect(utilsCalls(READING)).toHaveLength(0);
      setQueryState(path, { dataUpdatedAt: 200 });
      rerender();
      expect(utilsCalls(READING)).toHaveLength(1);
    },
  );
});
