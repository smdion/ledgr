import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import {
  holdMutation,
  resetTrpcMock,
  setQuery,
  setQueryState,
  type MockOutput,
} from "./trpc-mock";

// Smoke test for RetirementContent — asserts the 3 tabs render, key KPI labels
// appear (rendered via the mocked ProjectionCard), and tab switching works.
// Child components are stubbed so we don't pull in recharts or hit the engine.

const projection = vi.hoisted(() => ({ throws: false }));
vi.mock("@/components/retirement-projection", () => ({
  ProjectionCard: ({
    savedSettings,
    savedPicks,
  }: {
    savedSettings?: ReactNode;
    savedPicks?: object;
  }) => {
    if (projection.throws) throw new Error("projection render");
    return (
      <div data-testid="projection-card">
        {savedSettings}
        <output>{JSON.stringify(savedPicks)}</output>
      </div>
    );
  },
}));

vi.mock("@/components/retirement-projection/withdrawal-comparison", () => ({
  WithdrawalComparisonCard: () => (
    <div data-testid="withdrawal-comparison">Comparison</div>
  ),
}));

vi.mock("@/components/retirement/plan-health", () => ({
  PlanHealthCard: () => (
    <div data-testid="plan-health">Projection Health Content</div>
  ),
}));

vi.mock("@/components/retirement/strategy-guide-panel", () => ({
  StrategyGuideButton: () => null,
}));

// The Profile settings band is stubbed like the other cards above: this
// smoke test is about tab structure, not the band's own content.
vi.mock("@/components/retirement/profile-settings-band", () => ({
  ProfileSettingsBand: () => <div data-testid="profile-settings-band" />,
}));

vi.mock("@/lib/hooks/use-active-retirement-profile", () => ({
  useActiveRetirementProfile: () => [null, vi.fn()],
}));

vi.mock("@/components/ui/card", () => ({
  Card: ({
    children,
    title,
  }: {
    children: React.ReactNode;
    title?: React.ReactNode;
  }) => (
    <div data-testid="card">
      {title && <div>{title}</div>}
      {children}
    </div>
  ),
}));

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/components/ui/inline-edit", () => ({
  InlineEdit: ({ value }: { value: string }) => <span>{value}</span>,
  InlineSelect: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/ui/page-header", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("@/components/ui/empty-state", () => ({
  EmptyState: ({ message }: { message: string }) => <div>{message}</div>,
}));
vi.mock("@/components/ui/skeleton", () => ({
  Skeleton: () => <div data-testid="skeleton" />,
  SkeletonChart: () => <div data-testid="skeleton-chart" />,
}));

vi.mock("@/lib/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(v: T) => v,
}));
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({
    input: {
      selection: {},
    },
    ready: true,
    gate: [],
    ids: {
      contributionProfileId: null,
      salaryProfileId: null,
      retirementProfileId: null,
      snapshotId: null,
    },
  }),
}));
vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedSetting: <T,>(_key: string, initial: T) => [initial, vi.fn()],
}));
vi.mock("@/lib/hooks/use-active-contrib-profile", () => ({
  useActiveContributionProfile: () => [null, vi.fn()],
}));
vi.mock("@/lib/hooks/use-active-salary-profile", () => ({
  useActiveSalaryProfile: () => [null, vi.fn()],
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ activeScenario: null }),
}));

const mockSettings = {
  personId: 1,
  profileId: 1,
  retirementAge: 65,
  endAge: 95,
  annualInflation: "0.03",
  salaryAnnualIncrease: "0.03",
  salaryCap: null,
  withdrawalStrategy: "fixed",
  filingStatus: "single",
  spendingRaise: "0.03",
};

const mockProjectionData = {
  settings: mockSettings,
  people: [{ id: 1, name: "Alice", birthYear: 1990 }],
  perPersonSettings: [
    {
      personId: 1,
      name: "Alice",
      birthYear: 1990,
      retirementAge: 65,
      endAge: 95,
    },
  ],
  returnRateSummary: { schedule: [{ age: 40, rate: 0.07 }] },
  combinedSalary: 100000,
  accumulationBudgetProfileId: null,
  accumulationBudgetColumn: 0,
  decumulationBudgetProfileId: null,
  decumulationBudgetColumn: 0,
  budgetProfileSummaries: [],
  planHealth: { callouts: [] },
  result: { projectionByYear: [] },
};

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

/** What computeStrategyComparison returns (null = nothing yet). */
const COMPARISON = "projection.computeStrategyComparison";

describe("RetirementContent smoke", () => {
  // The page's first import transforms its whole tree; on a cold runner that
  // alone outlasts one case's timeout, so it is paid once here.
  beforeAll(async () => {
    await import("@/app/(dashboard)/retirement/retirement-content");
  }, 120_000);

  beforeEach(() => {
    vi.clearAllMocks();
    resetTrpcMock();
    setQuery("contributionProfile.list", []);
    // The independent Salary Profile axis (useActiveSalaryProfile). An empty
    // list is the "nothing to resolve" case: the hook leaves the active id
    // alone rather than re-pointing it.
    setQuery("salaryProfile.list", []);
    setQuery("netWorth.listSnapshotTotals", []);
    // The fixture is a partial projection with the stored-row field types,
    // which the procedure's (serialized) output type doesn't have.
    const projection: unknown = mockProjectionData;
    setQuery(
      "projection.getProjectionMetadata",
      projection as MockOutput<"projection.getProjectionMetadata">,
    );
    setQuery(COMPARISON, null);
    setQuery("retirement.retirementProfiles.list", []);
    // No write settled before (no onSuccess): keep it so.
    for (const path of [
      "retirement.retirementSettings.upsert",
      "retirement.retirementProfilePeople.upsertPerson",
    ] as const)
      holdMutation(path);
  });

  it("the comparison tab asks for the growth choice when none is made, not Loading", async () => {
    setQuery(COMPARISON, {
      strategies: [],
      activeStrategy: null,
      notConfigured: "no_growth_choice",
    });
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    fireEvent.click(screen.getByRole("tab", { name: "Strategy Comparison" }));
    expect(
      screen.getByText(/^Choose what this Retirement profile grows at\./),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Choose what it grows at" }),
    ).toHaveAttribute("href", expect.stringContaining("tab=retirement"));
    expect(screen.queryByTestId("skeleton")).toBeNull();
  });

  it("the comparison tab says what it is doing while it runs", async () => {
    setQuery(COMPARISON, undefined);
    setQueryState(COMPARISON, { isLoading: true, isPending: true });
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    fireEvent.click(screen.getByRole("tab", { name: "Strategy Comparison" }));
    expect(
      screen.getByText(/^Running the Simulation for each strategy\./),
    ).toBeInTheDocument();
  });

  it("the comparison tab says a run that was cut off failed, and offers Retry", async () => {
    setQuery(COMPARISON, undefined);
    setQueryState(COMPARISON, {
      isError: true,
      error: new Error("network error"),
    });
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    fireEvent.click(screen.getByRole("tab", { name: "Strategy Comparison" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't load the strategy comparison. Try again.",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("waits for the band's growth model on the Projection tab, but not past a failure", async () => {
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    setQueryState("growthModel.get", { isLoading: true });
    const { unmount } = renderWithApp(<RetirementContent />, {
      role: "admin",
    });
    expect(screen.queryByTestId("projection-card")).toBeNull();
    unmount();
    setQueryState("growthModel.get", { isError: true, error: new Error("x") });
    renderWithApp(<RetirementContent />, { role: "admin" });
    expect(screen.getByTestId("projection-card")).toBeInTheDocument();
    // The Profile panel goes to the projection, which holds it in Adjust.
    expect(
      within(screen.getByTestId("projection-card")).getByTestId(
        "profile-settings-band",
      ),
    ).toBeInTheDocument();
  });

  it("gives the projection the snapshot picker and what is picked; the other tabs keep the picker", async () => {
    setQuery("netWorth.listSnapshotTotals", [
      { id: 1, date: "2026-06-30", total: 400_000 },
      { id: 2, date: "2026-09-30", total: 420_000 },
    ] as MockOutput<"netWorth.listSnapshotTotals">);
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    const card = screen.getByTestId("projection-card");
    expect(within(card).getByLabelText("Portfolio Snapshot")).toHaveValue("");
    expect(within(card).getByRole("status")).toHaveTextContent(
      '{"profile":"Current Retirement","retire":"65","snapshot":null}',
    );
    expect(screen.getAllByLabelText("Portfolio Snapshot")).toHaveLength(1);
    for (const tab of ["Strategy Comparison", "Projection Health"]) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      expect(screen.getAllByLabelText("Portfolio Snapshot")).toHaveLength(1);
    }
  });

  it("offers the reset for a snapshot pick that can't be read, with nothing else to pick", async () => {
    const { SnapshotPicker } =
      await import("@/app/(dashboard)/retirement/snapshot-picker");
    const setSnapshotId = vi.fn();
    const picker = (unreadable: boolean) => (
      <SnapshotPicker
        snapshots={[]}
        snapshotId={null}
        unreadable={unreadable}
        setSnapshotId={setSnapshotId}
        admin
      />
    );
    const { rerender } = renderWithApp(picker(false), { role: "admin" });
    expect(screen.queryByLabelText("Portfolio Snapshot")).toBeNull();
    rerender(picker(true));
    fireEvent.click(screen.getByRole("button", { name: "Reset to latest" }));
    expect(setSnapshotId).toHaveBeenCalledWith(null);
  });

  it("keeps the Profile panel when the projection fails to render", async () => {
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    projection.throws = true;
    try {
      const { rerender } = renderWithApp(<RetirementContent />, {
        role: "admin",
      });
      expect(screen.queryByTestId("projection-card")).toBeNull();
      expect(
        screen.getByText("This card encountered an error"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("profile-settings-band")).toBeInTheDocument();
      // A saved setting reloads the profile's settings: the projection tries again.
      projection.throws = false;
      const saved: unknown = {
        ...mockProjectionData,
        settings: { ...mockProjectionData.settings },
      };
      setQuery(
        "projection.getProjectionMetadata",
        saved as MockOutput<"projection.getProjectionMetadata">,
      );
      rerender(<RetirementContent />);
      expect(screen.getByTestId("projection-card")).toBeInTheDocument();
    } finally {
      projection.throws = false;
      quiet.mockRestore();
    }
  });

  it("renders the 3 main tabs as one tab strip, Projection chosen", async () => {
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    const tabs = within(screen.getByRole("tablist")).getAllByRole("tab");
    expect(
      tabs.map((t) => t.getAttribute("aria-label") ?? t.textContent),
    ).toEqual(["Projection", "Strategy Comparison", "Projection Health"]);
    expect(screen.getByRole("tab", { name: "Projection" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("moves to the next tab with the arrow key", async () => {
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    fireEvent.keyDown(screen.getByRole("tab", { name: "Projection" }), {
      key: "ArrowRight",
    });
    expect(
      screen.getByRole("tab", { name: "Strategy Comparison" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  it("switches between tabs", async () => {
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    // Default tab shows projection card
    expect(screen.getByTestId("projection-card")).toBeInTheDocument();

    // Switch to Projection Health tab
    fireEvent.click(screen.getByRole("tab", { name: "Projection Health" }));
    expect(screen.getByTestId("plan-health")).toBeInTheDocument();
    expect(screen.queryByTestId("projection-card")).toBeNull();
  });

  it("shows the shared disclaimer under the projection; Projection Health's card has its own", async () => {
    const { RetirementContent } =
      await import("@/app/(dashboard)/retirement/retirement-content");
    renderWithApp(<RetirementContent />, { role: "admin" });
    const disclaimer =
      "Estimates from the figures and assumptions you entered. Not financial, tax or legal advice.";
    expect(screen.getByText(disclaimer)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Projection Health" }));
    // The stubbed card stands in for the real one, which renders it.
    expect(screen.queryByText(disclaimer)).toBeNull();
  });
});
