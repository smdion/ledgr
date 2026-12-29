import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { skipToken } from "@tanstack/react-query";
import {
  holdMutation,
  mutationCalls,
  queryCalls,
  queryRefetch,
  resetTrpcMock,
  setQuery,
  setQueryState,
} from "./trpc-mock";

// Smoke test for the Tools (Relocation Analysis) page. Asserts the main
// relocation form fields render, the projection comparison table header
// renders, and the year-adjustments panel header renders. Exercises the
// save-scenario mutation path.

vi.mock("@/lib/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(v: T) => v,
}));

vi.mock("@/components/ui/page-header", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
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
vi.mock("@/components/ui/skeleton", () => ({
  Skeleton: () => <div data-testid="skeleton" />,
  SkeletonChart: () => <div data-testid="skeleton-chart" />,
}));
vi.mock("@/components/ui/toggle", () => ({
  Toggle: ({ label }: { label: string }) => <label>{label}</label>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onClick,
    disabled,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

// columnTotals isn't in budget.listProfileChoices' output: kept as the test had it.
const budgetProfiles = [
  {
    id: 1,
    name: "Default",
    isActive: true,
    columnLabels: ["Base"],
    columnTotals: [4000],
  },
];

const pickerProfiles = [
  {
    id: 1,
    name: "Default",
    isActive: true,
    columnLabels: ["Base"],
    columnTotals: [4000],
    columnMonths: null,
    weightedAnnualTotal: null,
  },
];

const contributions = {
  annualContributions: 20000,
  employerMatch: 5000,
  combinedSalary: 100000,
  incompleteAccountIds: [],
  notes: [],
};

const mockRelocData = {
  scenarios: {
    current: { budgetProfiles: pickerProfiles, contributions },
    relocation: { budgetProfiles: pickerProfiles, contributions },
  },
  result: {
    current: { fiTarget: 1000000, leftOverRate: 0.25 },
    relocation: { fiTarget: 1150000, leftOverRate: 0.23 },
    monthlyExpenseDelta: 500,
    percentExpenseIncrease: 12,
    additionalNestEggNeeded: 150000,
    leftOverRateDrop: 0.02,
    warnings: [],
    reasons: [],
    steadyStateMonthlyFromPurchases: 0,
  },
};

// useBudgetProfilesList reads the active Plan's pins from scenario context.
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({
    activeScenario: null,
    isInScenario: false,
    getOverride: () => undefined,
  }),
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

describe("ToolsPage smoke", () => {
  beforeEach(() => {
    resetTrpcMock();
    // useBudgetProfilesList -> usePersistedSetting reads this.
    setQuery("settings.appSettings.list", []);
    setQuery("budget.listProfileChoices", budgetProfiles);
    setQuery("contributionProfile.list", []);
    setQuery("salaryProfile.list", []);
    setQuery("people.list", [
      { id: 1, name: "Alice", dateOfBirth: "1990-06-01", isPrimaryUser: true },
    ]);
    setQuery("projection.relocationScenarios.list", []);
    setQuery("retirement.retirementProfiles.list", []);
    setQuery("projection.computeRelocationFiProjection", {
      currentBalanceAtRetirement: 1500000,
      relocationBalanceAtRetirement: 1200000,
      relocationFiTarget: 1150000,
      isViableNow: false,
      earliestRelocateAge: 50,
      earliestRelocateYear: 2036,
      recommendedPortfolioToRelocate: 900000,
      projectionRows: [],
      blended: null,
      move: { year: 2036, source: "earliest" },
      currentFiYear: null,
      relocationFiYear: null,
      purchaseHit: 0,
      purchaseMonthlyCost: 0,
      annualInflation: 0.035,
      planStart: { year: 2026, yearShareLeft: 1 },
    });
    setQuery("projection.computeRelocationAnalysis", mockRelocData);
    // No write settles: the test reads that the save was sent.
    for (const path of [
      "settings.appSettings.upsert",
      "contributionProfile.setActive",
      "salaryProfile.setActive",
      "projection.relocationScenarios.save",
      "projection.relocationScenarios.delete",
    ] as const)
      holdMutation(path);
  });

  it("renders relocation form fields and key section headers", async () => {
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    // Page header
    expect(screen.getByText("Relocation")).toBeInTheDocument();

    // Form fields for current and target location
    expect(screen.getByText("Current Budget")).toBeInTheDocument();
    expect(screen.getByText("Relocation Budget")).toBeInTheDocument();

    // Year-adjustments panel header
    expect(
      screen.getByText("Year-by-Year Expense Adjustments"),
    ).toBeInTheDocument();

    // Portfolio projection comparison table header
    expect(
      screen.getByText("Portfolio Projection Comparison"),
    ).toBeInTheDocument();
  });

  it("reads ages from people, never running a projection for them", async () => {
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });
    expect(queryCalls("people.list").length).toBeGreaterThan(0);
    expect(queryCalls("projection.computeProjection")).toEqual([]);
  });

  it("with no budget profile, Save is disabled and the page says why", async () => {
    setQuery("budget.listProfileChoices", []);
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    expect(screen.getByRole("button", { name: /^Save$/i })).toBeDisabled();
    expect(screen.getByText(/This needs a budget profile/)).toBeInTheDocument();
    // No profile id stands in for the missing one: neither query runs.
    for (const path of [
      "projection.computeRelocationAnalysis",
      "projection.computeRelocationFiProjection",
    ] as const)
      expect(new Set(queryCalls(path))).toEqual(new Set([skipToken]));
  });

  it("with a budget profile and no analysis, it names retirement settings too", async () => {
    setQuery("projection.computeRelocationAnalysis", {
      result: null,
      scenarios: null,
    });
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    expect(screen.getByText(/retirement settings/)).toBeTruthy();
    expect(screen.queryByText(/Create a budget profile first/i)).toBeNull();
  });

  it("names a failed relocation analysis and offers Retry", async () => {
    setQuery("projection.computeRelocationAnalysis", undefined);
    setQueryState("projection.computeRelocationAnalysis", {
      error: new Error("boom"),
    });
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    expect(
      screen.getByText("Couldn't load the relocation analysis. Try again."),
    ).toBeTruthy();
    expect(screen.queryByText(/This needs a budget profile/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      queryRefetch("projection.computeRelocationAnalysis"),
    ).toHaveBeenCalled();
  });

  it.each([
    [1, 1],
    [3, 1],
  ])(
    "the current arm reads the Budget page's active column (%i) until one is picked, inside its profile's columns",
    async (activeColumn, sent) => {
      setQuery("budget.listProfileChoices", [
        { ...budgetProfiles[0]!, columnLabels: ["Lean", "Standard"] },
      ]);
      setQuery("settings.appSettings.list", [
        { key: "budget_active_column", value: activeColumn },
      ]);
      const { ToolsContent } =
        await import("@/app/(dashboard)/tools/tools-content");
      renderWithApp(<ToolsContent />, { role: "admin" });

      const inputs = queryCalls("projection.computeRelocationAnalysis");
      expect(inputs.at(-1)).toMatchObject({
        currentBudgetColumn: sent,
        relocationBudgetColumn: 1,
      });
    },
  );

  /** The active Retirement Profile (the lowest id), with its FI target spending and column. */
  const retirementProfile = (
    fiSpending: "todays_budget" | "retirement_budget",
    retirementBudgetColumn: number | null,
    retirementBudgetProfileId: number | null = null,
    retirementBudgetAmount: string | null = null,
  ) => [
    {
      id: 4,
      name: "Base",
      fiSpending,
      retirementBudgetProfileId,
      retirementBudgetColumn,
      retirementBudgetAmount,
    },
  ];
  const threeColumns = ["Lean", "Standard", "High"];
  /** Renders the page with these Retirement Profiles and the Budget page's active column. */
  async function renderWith(
    profiles: ReturnType<typeof retirementProfile>,
    activeColumn: number,
    columnLabels = threeColumns,
  ) {
    setQuery("budget.listProfileChoices", [
      { ...budgetProfiles[0]!, columnLabels },
      {
        ...budgetProfiles[0]!,
        id: 2,
        name: "Lakeside",
        isActive: false,
        columnLabels: threeColumns,
      },
    ]);
    setQuery("settings.appSettings.list", [
      { key: "budget_active_column", value: activeColumn },
    ]);
    setQuery("retirement.retirementProfiles.list", profiles);
    const pickers = [1, 2].map((id) => ({
      ...pickerProfiles[0]!,
      id,
      isActive: id === 1,
      columnLabels: threeColumns,
      columnTotals: [3000, 4000, 5000],
    }));
    setQuery("projection.computeRelocationAnalysis", {
      ...mockRelocData,
      scenarios: {
        current: { budgetProfiles: pickers, contributions },
        relocation: { budgetProfiles: pickers, contributions },
      },
    });
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });
  }
  const sentColumn = () =>
    queryCalls("projection.computeRelocationAnalysis").at(-1);

  it.each([
    ["retirement_budget", 0, 0],
    ["retirement_budget", 2, 2],
    ["retirement_budget", 7, 2],
    ["retirement_budget", null, 1],
    ["todays_budget", 0, 1],
  ] as const)(
    "the relocation arm starts on the Retirement budget's column in Retirement budget mode (%s, column %s: sends %i)",
    async (fiSpending, column, sent) => {
      await renderWith(retirementProfile(fiSpending, column), 1);
      expect(sentColumn()).toMatchObject({ relocationBudgetColumn: sent });
    },
  );

  it("reads a Retirement budget whose Budget Profile is gone at the active column", async () => {
    await renderWith(retirementProfile("retirement_budget", 2, 99), 1);
    expect(sentColumn()).toMatchObject({ relocationBudgetColumn: 1 });
  });

  it("sends column 0, which the query takes, for a Budget Profile stored with no columns", async () => {
    await renderWith(retirementProfile("retirement_budget", 2), 1, []);
    expect(sentColumn()).toMatchObject({ relocationBudgetColumn: 0 });
  });

  it("starts the relocation arm on the Retirement budget's own Budget Profile", async () => {
    await renderWith(retirementProfile("retirement_budget", 2, 2), 0);
    expect(sentColumn()).toMatchObject({
      currentProfileId: 1,
      relocationProfileId: 2,
      relocationBudgetColumn: 2,
      relocationYearlyExpense: null,
    });
  });

  it("keeps the relocation arm on the active Budget Profile in Today's Budget mode", async () => {
    await renderWith(retirementProfile("todays_budget", 2, 2, "50000"), 0);
    expect(sentColumn()).toMatchObject({
      relocationProfileId: 1,
      relocationBudgetColumn: 1,
      relocationExpenseOverride: null,
      relocationYearlyExpense: null,
    });
  });

  describe("with a typed Retirement budget", () => {
    const customField = () =>
      screen.getByLabelText<HTMLInputElement>(
        "Relocation budget custom monthly amount",
      );
    const typed = () =>
      retirementProfile("retirement_budget", 2, null, "50000");

    it("starts the relocation arm on that yearly amount, shown by month", async () => {
      await renderWith(typed(), 0);
      expect(sentColumn()).toMatchObject({ relocationYearlyExpense: 50000 });
      expect(customField().value).toBe("4166.67");
    });

    it("starts it on $0 when the typed amount is $0", async () => {
      await renderWith(retirementProfile("retirement_budget", 2, null, "0"), 0);
      expect(sentColumn()).toMatchObject({
        relocationExpenseOverride: 0,
        relocationYearlyExpense: 0,
      });
    });

    it.each([
      [
        "a Budget Profile",
        () =>
          fireEvent.change(screen.getByLabelText(/Relocation Budget/), {
            target: { value: "2" },
          }),
        { relocationProfileId: 2, relocationExpenseOverride: null },
      ],
      [
        "a column",
        () =>
          fireEvent.change(screen.getByLabelText("Relocation budget column"), {
            target: { value: "0" },
          }),
        { relocationBudgetColumn: 0, relocationExpenseOverride: null },
      ],
      [
        "a custom amount",
        () => fireEvent.change(customField(), { target: { value: "3000" } }),
        { relocationExpenseOverride: 3000 },
      ],
      [
        "clear",
        () => fireEvent.click(screen.getByRole("button", { name: "clear" })),
        { relocationBudgetColumn: 2, relocationExpenseOverride: null },
      ],
    ] as const)("drops it once the user picks %s", async (_, pick, sent) => {
      await renderWith(typed(), 0);
      pick();
      expect(sentColumn()).toMatchObject({
        ...sent,
        relocationYearlyExpense: null,
      });
    });
  });

  it("keeps the Retirement budget's column when the relocation arm's Budget Profile changes", async () => {
    await renderWith(retirementProfile("retirement_budget", 2), 0);
    fireEvent.change(screen.getByLabelText(/Relocation Budget/), {
      target: { value: "2" },
    });
    expect(sentColumn()).toMatchObject({
      relocationProfileId: 2,
      relocationBudgetColumn: 2,
    });
  });

  it("keeps the active column when the current arm's Budget Profile changes", async () => {
    await renderWith(retirementProfile("todays_budget", null), 1);
    fireEvent.change(screen.getByLabelText(/Current Budget/), {
      target: { value: "2" },
    });
    expect(sentColumn()).toMatchObject({
      currentProfileId: 2,
      currentBudgetColumn: 1,
    });
  });

  it("waits for the Retirement Profiles before it sends an unpicked relocation arm", async () => {
    setQuery("retirement.retirementProfiles.list", undefined);
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    expect(new Set(queryCalls("projection.computeRelocationAnalysis"))).toEqual(
      new Set([skipToken]),
    );
  });

  it("waits for the active column before it sends an unpicked current arm", async () => {
    setQuery("settings.appSettings.list", undefined);
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    for (const path of [
      "projection.computeRelocationAnalysis",
      "projection.computeRelocationFiProjection",
    ] as const)
      expect(new Set(queryCalls(path))).toEqual(new Set([skipToken]));
  });

  it("a scenario it doesn't cover shows one message in place of the result, and stays editable", async () => {
    setQuery("projection.computeRelocationFiProjection", {
      refused: { kind: "purchase-loan-no-term", name: "Boat", year: 2030 },
    });
    setQuery("projection.relocationScenarios.list", [
      {
        id: 5,
        name: "Coast",
        params: {
          currentProfileId: 1,
          currentBudgetColumn: 0,
          currentExpenseOverride: null,
          relocationProfileId: 1,
          relocationBudgetColumn: 0,
          relocationExpenseOverride: null,
          yearAdjustments: [],
          largePurchases: [
            {
              name: "Boat",
              purchasePrice: 30000,
              downPaymentPercent: 0.2,
              purchaseYear: 2030,
            },
          ],
          currentContributionProfileId: null,
          relocationContributionProfileId: null,
          moveYear: null,
        },
      },
    ]);
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });
    fireEvent.change(screen.getByLabelText("Saved scenario"), {
      target: { value: "5" },
    });
    expect(
      screen.getByText(/^Loan Term: Large purchase "Boat"/),
    ).toBeInTheDocument();
    expect(screen.getByText("Boat")).toBeInTheDocument();
    expect(screen.queryByText("Monthly Cost from Purchases")).toBeNull();
    expect(screen.queryByText("Additional Nest Egg Needed")).toBeNull();
    expect(screen.queryByText("Portfolio Projection Comparison")).toBeNull();
    expect(screen.getByLabelText("Planned Move Year")).toBeInTheDocument();
    expect(screen.getByText("+ Add Purchase")).toBeInTheDocument();
  });

  it("invokes the save-scenario mutation path", async () => {
    const { ToolsContent } =
      await import("@/app/(dashboard)/tools/tools-content");
    renderWithApp(<ToolsContent />, { role: "admin" });

    // Click the top-level Save button (no selectedScenarioId → opens dialog)
    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

    // A Name input appears inside the save dialog
    const nameInput = screen.getByPlaceholderText(/Scenario name/i);
    fireEvent.change(nameInput, { target: { value: "My Move" } });

    // There are now 2 Save buttons: the top one and the dialog one — click
    // the dialog Save (second occurrence) to trigger the mutation.
    const saveBtns = screen.getAllByRole("button", { name: /^Save$/i });
    fireEvent.click(saveBtns[saveBtns.length - 1]!);

    expect(
      mutationCalls("projection.relocationScenarios.save"),
    ).not.toHaveLength(0);
  });
});
