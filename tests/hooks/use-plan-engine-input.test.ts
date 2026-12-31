/** The plan's projection request sends the saved snapshot pick when it is an id. The server stops
 *  on another saved value (stored-values/plan-problems). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePlanEngineInput } from "@/lib/hooks/use-plan-engine-input";
import { resetTrpcMock, setQuery } from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));

beforeEach(() => {
  localStorage.clear();
  resetTrpcMock();
  setQuery("contributionProfile.list", []);
  setQuery("salaryProfile.list", []);
  setQuery("retirement.retirementProfiles.list", []);
});

describe("usePlanEngineInput", () => {
  it.each([
    [7, 7],
    ["7", 7],
    ["seven", undefined],
    [-1, undefined],
    [null, undefined],
  ])("sends a saved snapshot %j as %j", (stored, snapshotId) => {
    setQuery("settings.appSettings.list", [
      { key: "retirement_snapshot_id", value: stored },
    ]);
    const plan = renderHook(() => usePlanEngineInput()).result.current;
    expect(plan.input.snapshotId).toBe(snapshotId);
  });
});
