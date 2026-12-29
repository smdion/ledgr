/**
 * Regression test for a live-household bug: the "Clear
 * Cache" button in McResultsSection wiped the SERVER-side
 * `projection_cache` table (confirmed working, via `clearProjectionCache`)
 * but never invalidated the BROWSER's own client-side `computeProjection`
 * query cache — so a household that changed `rothBracketTarget` and hit
 * "Clear Cache" kept seeing the old projection numbers in their already-
 * open tab, because nothing told that tab to actually refetch. The
 * server would have recomputed fresh on its NEXT request; the bug was
 * that the client never made one.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { McResultsSection } from "@/components/retirement-projection/simulation/projection-mc-results";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import { resetTrpcMock, utilsCalls } from "../trpc-mock";

vi.mock("@/lib/hooks/use-high-income-line", () => ({
  useHighIncomeLine: () => ({
    threshold: 200_000,
    basis: "MFJ",
    defaultThreshold: 200_000,
    setSaved: vi.fn(),
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

function baseState(overrides: Partial<ProjectionState> = {}): ProjectionState {
  const clearProjectionCacheMutation = {
    mutate: vi.fn(),
    isPending: false,
  };
  const state = {
    result: { projectionByYear: [] },
    projectionMode: "monteCarlo" as const,
    simulationLoading: false,
    mcQuery: {
      error: null,
      data: {
        result: { warnings: [], numTrials: 1000 },
        simulationInputs: {
          preset: "default",
          presetLabel: "Default",
          taxMode: "simple",
          hasAssetClassOverrides: false,
          blendedReturn: 0.07,
          blendedVol: 0.12,
          withdrawalStrategy: "fixed",
          inflationRisk: { meanRate: 0.025, stdDev: 0.01 },
          assetClasses: [],
          currentAllocation: {},
          lifetimeMedianRate: 0.06,
          returns: { source: "history", unusedBecause: null },
          computedAt: null,
        },
      },
    },
    setShowAssumptions: vi.fn(),
    runMonteCarlo: vi.fn(),
    runCoastFireSimulation: vi.fn(),
    yearOfAge: (age: number) => 2026 + age - 40,
    planYearOf: (year: number) => ({ year, ages: [], label: String(year) }),
    clearProjectionCacheMutation,
    ...overrides,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  return state as ProjectionState;
}

describe("McResultsSection — Clear Cache client-invalidation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    user.current = { name: "Alex", role: "admin", permissions: [] };
    resetTrpcMock();
  });

  it("offers a viewer no Clear Cache button", () => {
    user.current = { name: "Alex", role: "viewer", permissions: [] };
    render(<McResultsSection state={baseState()} />);
    expect(
      screen.getByRole("button", { name: /View Assumptions/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear Cache" })).toBeNull();
  });

  it("offers Re-run only while the Simulation does not run by itself", () => {
    const { unmount } = render(
      <McResultsSection state={baseState({ mcAutoloadEnabled: false })} />,
    );
    expect(screen.getByRole("button", { name: "Re-run" })).toBeInTheDocument();
    unmount();
    render(<McResultsSection state={baseState({ mcAutoloadEnabled: true })} />);
    expect(screen.queryByRole("button", { name: "Re-run" })).toBeNull();
  });

  it("leaves the Social Security mark to the headline cards above, and keeps the other warnings", () => {
    const people = [{ name: "Alex", socialSecurityPia: null }];
    // eslint-disable-next-line no-restricted-syntax -- only the fields the mark reads
    const fields = { enginePerPersonSettings: people } as unknown;
    const state = baseState(fields as Partial<ProjectionState>);
    state.mcQuery.data!.result!.warnings = [
      socialSecurityMark(people)!,
      "Another warning",
    ];
    render(<McResultsSection state={state} />);
    expect(screen.getByText("Another warning")).toBeInTheDocument();
    expect(screen.queryByText(/Social Security not entered/)).toBeNull();
  });

  it("invalidates the client-side projection query cache once the server-side clear succeeds", () => {
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    const state = baseState();
    render(<McResultsSection state={state} />);

    fireEvent.click(screen.getByText("Clear Cache"));

    // The mutation's own success handler is what triggers invalidation --
    // simulate the mutation resolving successfully, same as the real
    // clearProjectionCacheMutation would after clearProjectionCache()
    // deletes the server-side rows.
    const [, options] = (
      state.clearProjectionCacheMutation.mutate as ReturnType<typeof vi.fn>
    ).mock.calls[0]!;
    options.onSuccess({ cleared: 5 });

    expect(utilsCalls("projection.invalidate")).toHaveLength(1);
  });

  it("doesn't clear anything (or invalidate) when the user cancels the confirm dialog", () => {
    vi.stubGlobal(
      "confirm",
      vi.fn(() => false),
    );
    const state = baseState();
    render(<McResultsSection state={state} />);

    fireEvent.click(screen.getByText("Clear Cache"));

    expect(state.clearProjectionCacheMutation.mutate).not.toHaveBeenCalled();
    expect(utilsCalls("projection.invalidate")).toHaveLength(0);
  });
});
