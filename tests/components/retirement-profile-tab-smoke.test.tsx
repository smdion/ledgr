import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
import { makePersonSettings } from "./fixtures/retirement-settings";
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
  settleMutation,
  utilsCalls,
  type MockOutput,
} from "./trpc-mock";

// Smoke test for RetirementProfileTab, the "Projection Assumptions" card on
// Profiles → Retirement. It renders with real-shaped data, and the isAdmin
// gate holds: admin sees editable controls, non-admin sees the same
// values read-only. Child components stubbed so we don't pull in recharts
// or hit the engine — same pattern as retirement-content-smoke.test.tsx.

const ADMIN: AppUser = { role: "admin" };
const VIEWER: AppUser = { role: "viewer" };
// A viewer holding only the contributionProfile permission.
const PICKER: AppUser = {
  role: "viewer",
  permissions: ["contributionProfile"],
};
let user = ADMIN;

vi.mock("@/components/retirement/strategy-guide-panel", () => ({
  StrategyGuideButton: () => null,
}));

vi.mock("@/components/dashboard/utils", () => ({
  CardBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

vi.mock("@/lib/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(v: T) => v,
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
  returnAfterRetirement: "0.05",
  annualInflation: "0.03",
  salaryAnnualIncrease: "0.03",
  salaryCap: null,
  withdrawalStrategy: "fixed",
  filingStatus: "single",
  spendingRaise: "0.03",
  socialSecurityPia: "2000",
  ssStartAge: 67,
  taxMultiplier: "1.0",
};

const mockProjectionData = {
  settings: mockSettings,
  people: [{ id: 1, name: "Alice", birthYear: 1990 }],
  perPersonSettings: [makePersonSettings()],
  // The server always sends a summary; an empty schedule is the least one.
  returnRateSummary: {
    currentRate: null,
    retirementRate: null,
    postRetirementRate: null,
    avgAccumulation: 0.07,
    schedule: [],
  },
  combinedSalary: 100000,
  salaryByPerson: { 1: 100000 },
  accumulationBudgetProfileId: null,
  accumulationBudgetColumn: 0,
  decumulationBudgetProfileId: null,
  decumulationBudgetColumn: 0,
  budgetProfileSummaries: [],
};

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

describe("RetirementProfileTab smoke", () => {
  // The tab's first import transforms its whole tree; on a cold runner that
  // alone outlasts one case's timeout, so it is paid once here.
  beforeAll(async () => {
    await import("@/components/profiles/retirement/retirement-profile-tab");
  }, 120_000);

  beforeEach(() => {
    vi.clearAllMocks();
    user = ADMIN;
    resetTrpcMock();
    setQuery("settings.appSettings.list", []);
    setQuery("contributionProfile.list", []);
    setQuery("salaryProfile.list", []);
    setQuery("retirement.retirementProfiles.list", []);
    // The fixture is a partial projection with the stored-row field types.
    setQuery(
      "projection.getProjectionMetadata",
      mockProjectionData as MockOutput<"projection.getProjectionMetadata">,
    );
    // retirement-profile-tab.tsx queries this directly (TaxesSection is a pure
    // presentational leaf, see retirement-sections-smoke.test.tsx) and
    // passes the result down as a prop. No data here matches "query hasn't
    // resolved yet" -- TaxesSection renders no recommendation either way, so
    // this smoke test's assertions are unaffected.
    setQuery("projection.computeWithdrawalBracketOptimizer", undefined);
    // RMD Handling's "Reinvested into" picker lists Retirement brokerages.
    setQuery("performance.performanceAccounts.list", []);
    // No write settled before (no onSuccess): keep it so.
    for (const path of [
      "retirement.retirementSettings.upsert",
      "retirement.retirementSettings.upsertPersonRaiseRate",
      "retirement.retirementProfilePeople.upsertPerson",
      "retirement.retirementProfiles.update",
    ] as const)
      holdMutation(path);
  });

  it("renders the relocated Projection Assumptions content", async () => {
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    expect(screen.getByText("Projection Assumptions")).toBeInTheDocument();
    expect(
      screen.getByText("Retirement budget and strategy"),
    ).toBeInTheDocument();
    expect(screen.getByText("Plan Assumptions")).toBeInTheDocument();
    expect(screen.getByText("Taxes in Retirement")).toBeInTheDocument();
  });

  it("the Retirement budget's set amount opens unchanged and saves as typed, cents included", async () => {
    setQuery("projection.getProjectionMetadata", {
      ...mockProjectionData,
      budgetProfileSummaries: [
        {
          id: 7,
          name: "Budget",
          isActive: true,
          columnLabels: ["Base"],
          columnTotals: [10_000],
          columnMonths: null,
          weightedAnnualTotal: null,
        },
      ],
      // The server's read of the stored money column.
      decumulationExpenseOverride: 90_000.25,
    } as MockOutput<"projection.getProjectionMetadata">);
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    const view = within(
      renderWithApp(<RetirementProfileTab locked={false} />, user).container,
    );
    fireEvent.click(view.getByText("$90,000.25/yr"));
    fireEvent.blur(view.getByDisplayValue("90000.25"));
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([]);
    fireEvent.click(view.getByText("$90,000.25/yr"));
    fireEvent.change(view.getByDisplayValue("90000.25"), {
      target: { value: "5000.50" },
    });
    fireEvent.blur(view.getByDisplayValue("5000.50"));
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([
      { id: 1, retirementBudgetAmount: 5_000.5 },
    ]);
  });

  it("picking the Retirement budget's Budget Profile saves it and its column in one write", async () => {
    const summary = {
      isActive: false,
      columnLabels: ["Base"],
      columnTotals: [10_000],
      columnMonths: null,
      weightedAnnualTotal: null,
    };
    setQuery("projection.getProjectionMetadata", {
      ...mockProjectionData,
      budgetProfileSummaries: [
        { ...summary, id: 7, name: "Budget", isActive: true },
        { ...summary, id: 8, name: "Lean" },
      ],
      decumulationExpenseOverride: null,
    } as MockOutput<"projection.getProjectionMetadata">);
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    fireEvent.change(screen.getByRole("combobox", { name: "Budget profile" }), {
      target: { value: "8" },
    });
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([
      { id: 1, retirementBudgetProfileId: 8 },
    ]);
  });

  it("a settings save shows at once, and a refused one shows the stored value again", async () => {
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    const view = renderWithApp(<RetirementProfileTab locked={false} />, user);
    const inflation = () =>
      within(screen.getByText("Inflation").parentElement!);
    fireEvent.click(inflation().getByRole("button"));
    const input = inflation().getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.blur(input);
    const upsert = "retirement.retirementSettings.upsert";
    await waitFor(() => expect(mutationCalls(upsert)).toHaveLength(1));
    view.rerender(<RetirementProfileTab locked={false} />);
    expect(inflation().getByText("25.00%")).toBeInTheDocument();
    settleMutation(upsert, { error: new Error("Must be from -10% to 20%") });
    await waitFor(() => {
      view.rerender(<RetirementProfileTab locked={false} />);
      expect(inflation().getByText("3.00%")).toBeInTheDocument();
    });
  });

  it.each([
    ["-0.01", "-1.00%"],
    ["0", "0.00%"],
    ["0.0225", "2.25%"],
  ])(
    "a saved inflation of %s opens and leaves with nothing saved, and takes a minus sign",
    async (saved, shown) => {
      setQuery("projection.getProjectionMetadata", {
        ...mockProjectionData,
        settings: { ...mockSettings, annualInflation: saved },
      } as MockOutput<"projection.getProjectionMetadata">);
      const { RetirementProfileTab } =
        await import("@/components/profiles/retirement/retirement-profile-tab");
      renderWithApp(<RetirementProfileTab locked={false} />, user);
      const inflation = within(screen.getByText("Inflation").parentElement!);
      const upsert = "retirement.retirementSettings.upsert";
      fireEvent.click(inflation.getByText(shown));
      fireEvent.blur(inflation.getByRole("spinbutton"));
      // A save goes out a tick after the blur.
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(mutationCalls(upsert)).toEqual([]);
      fireEvent.click(inflation.getByText(shown));
      const input = inflation.getByRole("spinbutton");
      fireEvent.change(input, { target: { value: "-2" } });
      fireEvent.blur(input);
      await waitFor(() =>
        expect(mutationCalls(upsert)).toEqual([
          expect.objectContaining({ annualInflation: "-0.02" }),
        ]),
      );
    },
  );

  it("an inflation rate the plan is held from shows as stored, with its note, and the held rate can be saved over it", async () => {
    const note = "The saved inflation rate of 25.00% is outside -10% to 20%.";
    setQuery("projection.getProjectionMetadata", {
      ...mockProjectionData,
      settings: {
        ...mockSettings,
        annualInflation: "0.2",
        inflationHeld: { stored: "0.25", notes: [note] },
      },
    } as MockOutput<"projection.getProjectionMetadata">);
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    expect(screen.getByText(note)).toBeInTheDocument();
    const inflation = within(screen.getByText("Inflation").parentElement!);
    fireEvent.click(inflation.getByText("25.00%"));
    const input = inflation.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "20" } });
    fireEvent.blur(input);
    await waitFor(() =>
      expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([
        expect.objectContaining({ annualInflation: "0.2" }),
      ]),
    );
  });

  it("a late refusal of an earlier save doesn't hide a later save", async () => {
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    const view = renderWithApp(<RetirementProfileTab locked={false} />, user);
    const inflation = () =>
      within(screen.getByText("Inflation").parentElement!);
    const upsert = "retirement.retirementSettings.upsert";
    for (const value of ["25", "4"]) {
      fireEvent.click(inflation().getByRole("button"));
      const input = inflation().getByRole("spinbutton");
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    }
    await waitFor(() => expect(mutationCalls(upsert)).toHaveLength(2));
    const rereads = () => utilsCalls("projection.invalidate").length;
    settleMutation(upsert, { index: 1 });
    expect(rereads()).toBe(1);
    settleMutation(upsert, {
      index: 0,
      error: new Error("Must be from -10% to 20%"),
    });
    // Let the refusal reach the save before checking the shown value.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    view.rerender(<RetirementProfileTab locked={false} />);
    expect(inflation().getByText("4.00%")).toBeInTheDocument();
  });

  it("picking the FI target spending saves it to the viewed profile", async () => {
    setQuery("retirement.retirementProfiles.list", [
      { id: 1, name: "Current", fiSpending: "todays_budget" },
    ]);
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    const select = screen.getByRole("combobox", { name: /FI target spending/ });
    expect(select).toHaveValue("todays_budget");
    fireEvent.change(select, { target: { value: "retirement_budget" } });
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([
      { id: 1, fiSpending: "retirement_budget" },
    ]);
  });

  it("admin: strategy select and tax controls are enabled", async () => {
    user = ADMIN;
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    for (const sel of screen.getAllByRole("combobox")) {
      expect(sel).not.toBeDisabled();
    }
  });

  it("non-admin: strategy select and tax controls render disabled, values still visible", async () => {
    user = VIEWER;
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    // Withdrawal Strategy select (retirementSettings.upsert-backed).
    const strategySelect = screen.getByDisplayValue("Fixed");
    expect(strategySelect).toBeDisabled();
    // Filing-status select inside TaxesSection is also upsert-backed.
    for (const btn of screen.getAllByRole("button", { name: "Off" })) {
      expect(btn).toBeDisabled();
    }
    // Values remain visible — read-only, not hidden.
    expect(screen.getByText("Taxes in Retirement")).toBeInTheDocument();
  });

  it.each([
    [false, true],
    [true, false],
  ])(
    "the Salary and Contribution Profile picks follow their own permission (locked %s: enabled %s)",
    async (locked, enabled) => {
      user = PICKER;
      const { RetirementProfileTab } =
        await import("@/components/profiles/retirement/retirement-profile-tab");
      renderWithApp(<RetirementProfileTab locked={locked} />, user);
      for (const name of ["Salary Profile", "Contribution Profile"]) {
        const pick = screen.getByRole("combobox", { name });
        if (enabled) expect(pick).toBeEnabled();
        else expect(pick).toBeDisabled();
      }
      // The admin-only settings stay read-only for this viewer.
      expect(screen.getByDisplayValue("Fixed")).toBeDisabled();
    },
  );

  // Form controls only: a button that opens an edit isn't counted here.
  it("the profile tabs' padlock locks every control on the tab", async () => {
    user = ADMIN;
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked />, user);
    const controls = [
      "combobox",
      "textbox",
      "spinbutton",
      "checkbox",
      "radio",
      "switch",
    ].flatMap((role) => screen.queryAllByRole(role));
    expect(controls.length).toBeGreaterThan(0);
    const open = controls
      .filter((c) => !c.matches(":disabled"))
      .map((c) => c.getAttribute("aria-label") ?? c.id);
    expect(open).toEqual([]);
  });

  it("holds the profile's growth card: its glide path pick, editable by permission", async () => {
    setQuery("growthModel.get", {
      retirementProfileId: 1,
      growthChoice: "custom",
      assetClasses: [],
      rows: [],
      customRows: [],
      customStart: [],
      typedRates: { rows: [], usedBy: 0, revision: "t" },
      needRows: ["typedRates"],
      source: null,
      limitedAges: null,
      stocksNowPercent: null,
      mixIssue: "none",
      rates: [],
      notes: [],
      revision: "r",
      returns: { source: "history", unusedBecause: null },
    });
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    const { unmount } = renderWithApp(
      <RetirementProfileTab locked={false} />,
      user,
    );
    const card = screen.getByRole("region", { name: "Growth choice" });
    const pick = within(card).getByRole("radiogroup", {
      name: "Growth choice",
    });
    expect(within(pick).getByRole("radio", { name: "Custom" })).toBeEnabled();
    expect(within(card).getByText("Custom glide path")).toBeInTheDocument();
    unmount();
    user = VIEWER;
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    const viewerPick = screen.getByRole("radiogroup", {
      name: "Growth choice",
    });
    const custom = within(viewerPick).getByRole("radio", { name: "Custom" });
    expect(custom).toBeDisabled();
  });

  it("the profile tabs' padlock locks the growth card: no pick or editor until unlocked", async () => {
    setQuery("growthModel.get", {
      retirementProfileId: 1,
      growthChoice: "custom",
      assetClasses: [],
      rows: [],
      customRows: [],
      customStart: [],
      typedRates: { rows: [], usedBy: 0, revision: "t" },
      needRows: ["typedRates"],
      source: null,
      limitedAges: null,
      stocksNowPercent: null,
      mixIssue: "none",
      rates: [],
      notes: ["A stored pick was unreadable."],
      revision: "r",
      returns: { source: "history", unusedBecause: null },
    });
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    const card = () =>
      within(screen.getByRole("region", { name: "Growth choice" }));
    // The growth choice.
    const radios = () => card().getAllByRole("radio");
    const view = renderWithApp(<RetirementProfileTab locked />, user);
    for (const radio of radios()) expect(radio).toBeDisabled();
    expect(card().queryByRole("button", { name: /^Edit / })).toBeNull();
    // The note on a stored choice Ledgr can't read stays while locked.
    expect(screen.getByText("A stored pick was unreadable.")).toHaveAttribute(
      "role",
      "note",
    );

    view.rerender(<RetirementProfileTab locked={false} />);
    for (const radio of radios()) expect(radio).toBeEnabled();
    expect(
      card().getByRole("button", { name: "Edit Custom glide path" }),
    ).toBeInTheDocument();
  });

  it("the padlock locks the tab's admin sections too", async () => {
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked />, user);
    expect(screen.getByDisplayValue("Fixed")).toBeDisabled();
  });
});

// A cleared percent field is no edit: it never saves 0%.
describe("RetirementProfileTab: clearing a percent field", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    user = ADMIN;
  });

  async function clearRaise(label: string) {
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    const field = within(screen.getByText(label).parentElement!);
    // The field itself comes first; a typed raise has its Follow inflation button after it.
    fireEvent.click(field.getAllByRole("button")[0]!);
    const input = field.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
  }

  it.each(["Pre-Retirement Raise", "Inflation"])(
    "one person: a cleared %s writes nothing",
    async (label) => {
      await clearRaise(label);
      expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([]);
      expect(
        mutationCalls("retirement.retirementSettings.upsertPersonRaiseRate"),
      ).toEqual([]);
    },
  );

  it("Follow inflation clears a person's raise", async () => {
    const { RetirementProfileTab } =
      await import("@/components/profiles/retirement/retirement-profile-tab");
    renderWithApp(<RetirementProfileTab locked={false} />, user);
    const raise = within(
      screen.getByText("Pre-Retirement Raise").parentElement!,
    );
    fireEvent.click(raise.getByRole("button", { name: "Follow inflation" }));
    expect(
      mutationCalls("retirement.retirementSettings.upsertPersonRaiseRate"),
    ).toEqual([{ profileId: 1, personId: 1, salaryAnnualIncrease: null }]);
  });

  it("two people: a cleared person's raise writes nothing", async () => {
    const people = [1, 2].map((personId) =>
      makePersonSettings({ personId, name: `P${personId}` }),
    );
    setQuery("projection.getProjectionMetadata", {
      ...mockProjectionData,
      perPersonSettings: people,
    } as MockOutput<"projection.getProjectionMetadata">);
    await clearRaise("P2's Pre-Retirement Raise");
    expect(
      mutationCalls("retirement.retirementSettings.upsertPersonRaiseRate"),
    ).toEqual([]);
  });
});
