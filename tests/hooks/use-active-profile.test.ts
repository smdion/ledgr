/**
 * The active Contribution, Salary and Retirement Profile in the browser: read from the kind's own
 * list, switched through the kind's own setActive. A switch must invalidate every downstream query
 * that reads the profile's data as an implicit input, or the rest of the app keeps showing numbers
 * computed under the previous active profile until an unrelated navigation refetches them.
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

const BY_EVERY_KIND = [
  "projection.invalidate",
  "netWorth.invalidate",
  "retirement.invalidate",
  "brokerage.invalidate",
  "budget.invalidate",
  "savings.invalidate",
] as const;
const BY_PAY = [
  ...BY_EVERY_KIND,
  "contribution.invalidate",
  "paycheck.invalidate",
  "contribution.accounts.invalidate",
] as const;

describe.each([
  {
    hook: useActiveContributionProfile,
    list: "contributionProfile.list" as const,
    setActive: "contributionProfile.setActive" as const,
    stale: ["contributionProfile.invalidate", ...BY_PAY] as const,
  },
  {
    hook: useActiveSalaryProfile,
    list: "salaryProfile.list" as const,
    setActive: "salaryProfile.setActive" as const,
    stale: ["salaryProfile.invalidate", ...BY_PAY] as const,
  },
  {
    hook: useActiveRetirementProfile,
    list: "retirement.retirementProfiles.list" as const,
    setActive: "retirement.retirementProfiles.setActive" as const,
    stale: BY_EVERY_KIND,
  },
])("$hook.name", ({ hook, list, setActive, stale }) => {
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

  it("invalidates every downstream query on a switch", () => {
    const { result } = renderHook(() => hook());
    act(() => {
      result.current[1](2);
    });
    for (const path of stale)
      expect(utilsCalls(path), path).not.toHaveLength(0);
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
