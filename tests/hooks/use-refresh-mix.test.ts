/**
 * A saved retirement age moves a built-in mix and the growth rule's line, so the write re-reads
 * every query outside the projection that shows them: the Mix chip and card, Settings, Benchmarks.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useRefreshMix,
  useRefreshRetirementPlan,
} from "@/lib/hooks/use-refresh-mix";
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

  it("after a Retirement Profile's settings change, re-reads its rows and the projection too", async () => {
    const { result } = renderHook(() => useRefreshRetirementPlan());
    await act(() => result.current());
    expect(utilsCalledPaths()).toEqual(
      [...MIX, "projection.invalidate", "retirement.invalidate"].sort(),
    );
  });
});
