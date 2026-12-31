/**
 * A saved mix re-reads every query outside the projection that shows it: the Mix chip and card,
 * Settings, Benchmarks.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useRefreshMix } from "@/lib/hooks/use-refresh-mix";
import { resetTrpcMock, utilsCalledPaths } from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));

beforeEach(() => resetTrpcMock());

const MIX = [
  "growthModel.get.invalidate",
  "growthModel.listUnanswered.invalidate",
  "investments.computeYearReturnRanges.invalidate",
  "investments.getHoldingsOverview.invalidate",
  "systemGlidePaths.list.invalidate",
];

describe("refreshing a mix", () => {
  it("re-reads every screen that shows the mix or the growth line", async () => {
    const { result } = renderHook(() => useRefreshMix());
    await act(() => result.current());
    expect(utilsCalledPaths()).toEqual(MIX);
  });
});
