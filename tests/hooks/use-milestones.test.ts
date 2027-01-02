/**
 * useMilestones reads each optional input for a viewer too, as the server's
 * recording does (tests/routers/milestones-active-input.test.ts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHookWithApp } from "../helpers/render-with-app";
import { useMilestones } from "@/lib/hooks/use-milestones";
import {
  queryOptions,
  resetTrpcMock,
  setQuery,
  setQueryState,
} from "../components/trpc-mock";

const state = vi.hoisted(() => ({ built: vi.fn() }));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));
vi.mock("@/lib/hooks/use-high-income-line", () => ({
  useHighIncomeLine: () => ({
    threshold: 200_000,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/lib/hooks/use-profile-id-setting", () => ({
  useIntegerSetting: () => [-1],
}));
vi.mock("@/lib/hooks/use-contribution-summary-input", () => ({
  useContributionSummaryInput: () => ({}),
}));
vi.mock("@/lib/hooks/use-year-end-targeting", () => ({
  useYearEndTargetingInput: () => undefined,
}));
vi.mock("@/lib/hooks/use-dashboard-projection", () => ({
  useDashboardProjection: () => ({
    data: undefined,
    isLoading: false,
    gate: [],
  }),
}));
vi.mock("@/lib/pure/advice/milestones/input", () => ({
  buildMilestoneInput: (args: unknown) => {
    state.built(args);
    return {};
  },
}));
vi.mock("@/lib/pure/advice/milestones/milestones", () => ({
  evaluateMilestones: () => [],
}));

beforeEach(() => {
  resetTrpcMock();
  state.built.mockClear();
  setQuery("milestones.computeInputs", {});
  setQuery("investments.getHoldingsOverview", {});
  setQuery("investments.computeBuyingMonths", []);
  setQuery("brokerage.listGoals", []);
});

/** The arguments the hook's last render built the milestone input from. */
function builtForViewer() {
  state.built.mockClear();
  renderHookWithApp(() => useMilestones(), { role: "viewer" });
  const args: unknown = state.built.mock.lastCall?.[0];
  expect(args).toBeTypeOf("object");
  return new Map(Object.entries(args ?? {}));
}

describe("useMilestones — optional inputs", () => {
  it("reads every one for a viewer", () => {
    const built = builtForViewer();
    for (const input of ["holdings", "buyingMonths", "brokerageGoals"])
      expect(built.get(input), input).not.toBeNull();
  });

  it("reads the savings on a full year at today's rate, beside this year's limits", () => {
    setQuery(
      "contribution.computeSummary",
      (input: { isFullYear?: boolean }) => ({
        spouses: input.isFullYear ? [1] : [2],
      }),
    );
    const built = builtForViewer();
    expect(built.get("contributions")).toEqual({ spouses: [2] });
    expect(built.get("fullYear")).toEqual({ spouses: [1] });
  });

  it("passes on the budget's amount left, read again on each visit; a failed read only drops it", () => {
    setQuery("savings.computeMonthlyLeft", 1_500);
    expect(builtForViewer().get("budgetLeft")).toBe(1_500);
    expect(queryOptions("savings.computeMonthlyLeft").at(-1)).toEqual({
      staleTime: 0,
    });
    // A failed re-read keeps its old data: the note goes, the milestones stay.
    setQueryState("savings.computeMonthlyLeft", { error: new Error("down") });
    expect(builtForViewer().get("budgetLeft")).toBeNull();
  });
});
