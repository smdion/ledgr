/**
 * The active Contribution, Salary and Retirement Profile in the browser: read from the kind's own
 * list, switched through the kind's own setActive. A switch must refresh every query, as most read
 * the active profile without naming it, or a page keeps numbers worked out under the last one.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useActiveContributionProfile } from "@/lib/hooks/use-active-contrib-profile";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { useActiveSalaryProfile } from "@/lib/hooks/use-active-salary-profile";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setMutationState,
  setQuery,
  utilsCalls,
} from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));

const LISTED = [
  { id: 1, isActive: true },
  { id: 2, isActive: false },
];

describe.each([
  {
    hook: useActiveContributionProfile,
    list: "contributionProfile.list" as const,
    setActive: "contributionProfile.setActive" as const,
  },
  {
    hook: useActiveSalaryProfile,
    list: "salaryProfile.list" as const,
    setActive: "salaryProfile.setActive" as const,
  },
  {
    hook: useActiveRetirementProfile,
    list: "retirement.retirementProfiles.list" as const,
    setActive: "retirement.retirementProfiles.setActive" as const,
  },
])("$hook.name", ({ hook, list, setActive }) => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetTrpcMock();
    setQuery(list, LISTED);
    setMutationResult(setActive, { ok: true });
  });

  it("reads the profile the list marks active, and none where none is", () => {
    expect(renderHook(() => hook()).result.current[0]).toBe(1);
    setQuery(list, [{ id: 2, isActive: false }]);
    expect(renderHook(() => hook()).result.current[0]).toBeNull();
  });

  it("switches through the kind's own setActive", async () => {
    const { result } = renderHook(() => hook());
    await act(async () => {
      result.current[1](2);
      await Promise.resolve();
    });
    expect(mutationCalls(setActive)).toEqual([{ id: 2 }]);
  });

  it("shows the profile being switched to while the switch runs", () => {
    setMutationState(setActive, { isPending: true, variables: { id: 2 } });
    expect(renderHook(() => hook()).result.current[0]).toBe(2);
  });

  // A list of queries left out the Dashboard's "Saved so far this year" once.
  it("refreshes every query on a switch, as applying a Plan does", () => {
    const { result } = renderHook(() => hook());
    act(() => {
      result.current[1](2);
    });
    expect(utilsCalls("invalidate")).toHaveLength(1);
  });
});

it.each([
  [useActiveContributionProfile, "contributionProfile.setActive"],
  [useActiveSalaryProfile, "salaryProfile.setActive"],
] as const)(
  "clearing the choice sends id: null, instead of silently no-op'ing (advisor-caught 2026-09-01)",
  async (hook, setActive) => {
    resetTrpcMock();
    setMutationResult(setActive, { ok: true });
    const { result } = renderHook(() => hook());
    await act(async () => {
      result.current[1](null);
      await Promise.resolve();
    });
    expect(mutationCalls(setActive)).toEqual([{ id: null }]);
  },
);
