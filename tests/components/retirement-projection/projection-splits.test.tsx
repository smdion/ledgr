/**
 * Tests for the extracted projection sub-components:
 * - ProjectionHeroKpis (deterministic + MC)
 * - ProjectionChart + ProjectionChartSkeleton
 * - McResultsSection
 *
 * Strategy: mock useProjectionState return value and render each component with
 * representative state shapes. Verify correct text/elements appear.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { setQuery } from "../trpc-mock";
import { HELD_HEIGHT_PX } from "@/components/ui/held-heights";
import {
  viewSimulation,
  type ProjectionView,
} from "@/components/retirement-projection/simulation-line-view";

// ---------------------------------------------------------------------------
// Shared mocks — heavy dependencies that all sub-components import transitively
// ---------------------------------------------------------------------------

vi.mock("recharts", () => ({
  ComposedChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="composed-chart">{children}</div>
  ),
  Bar: () => <div data-testid="bar" />,
  Area: () => <div data-testid="area" />,
  Line: () => <div data-testid="line" />,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ReferenceLine: ({ label }: { label?: { value?: string } }) => (
    <span data-testid="chart-mark">{label?.value}</span>
  ),
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
}));

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text?: string }) => (
    <span data-testid="help-tip" title={text} />
  ),
}));

// McResultsSection's "Clear Cache" button invalidates the client-side
// query cache directly (2026-08-29 fix — see
// tests/components/retirement-projection/projection-mc-results-clear-cache.test.tsx), which
// means it now calls trpc.useUtils() unconditionally on every render, not
// just when the button is reachable.
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

// CoastFireCard uses trpc.projection.computeCoastFire.useQuery internally,
// which requires a tRPC context we're not providing in this unit test.
// Mock it out — its rendering is tested elsewhere.
vi.mock("@/components/retirement-projection/coast-fire-card", () => ({
  CoastFireCard: () => <div data-testid="coast-fire-card" />,
}));

// ---------------------------------------------------------------------------
// Helpers — build minimal mock state matching useProjectionState return
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function baseMockState(overrides: Record<string, unknown> = {}): any {
  return {
    // Form state
    accumOverrides: [],
    setAccumOverrides: vi.fn(),
    decumOverrides: [],
    setDecumOverrides: vi.fn(),
    showLifeOverrides: false,
    setShowLifeOverrides: vi.fn(),
    personFilter: "all",
    isPersonFiltered: false,
    personFilterName: "",
    dbSalaryOverrides: [],
    dbBudgetOverrides: [],
    salaryByPerson: {},
    budgetProfileSummaries: [],
    enginePeople: [{ id: 1, name: "Alice", birthYear: 1990 }],
    primaryPersonId: 1,
    salaryOverridePersonId: 1,
    combinedSalary: 120000,
    annualExpenses: 60000,
    rothBracketPresets: ["0", "0.12", "0.22"],
    createSalaryOverride: { mutate: vi.fn() },
    deleteSalaryOverride: { mutate: vi.fn() },
    createBudgetOverride: { mutate: vi.fn() },
    deleteBudgetOverride: { mutate: vi.fn() },
    contributionProfileSummaries: [],
    engineSettings: {
      retirementAge: 65,
      endAge: 95,
      salaryAnnualIncrease: 0.03,
      annualInflation: 0.025,
      planStart: { year: 2026, yearShareLeft: 1 },
      withdrawalStrategy: "fixed",
    },

    // Queries
    engineQuery: { isLoading: false, error: null },
    mcPrefetchQuery: { data: null, isFetching: false },
    mcQuery: { data: null, error: null },
    viewSimulation: {
      run: null,
      chartRun: null,
      chartRunIsPreview: false,
      inputs: undefined,
      readsOwn: false,
    },
    simulationLoading: false,
    simulationBandsByYear: null,
    mcChartPending: false,
    coastFireQuery: { data: undefined },
    coastFireSimulationQuery: {
      data: null,
      isLoading: false,
      isFetching: false,
    },
    debouncedBaseInput: null,
    projectionView: "baseline",

    // Derived
    result: null,
    getPersonYearTotals: () => null,
    personDepletionInfo: null,
    visibleColumns: {
      balanceTaxTypes: new Set(["preTax", "taxFree", "hsa", "afterTax"]),
      balanceAccounts: new Set(["401k_trad"]),
    },
    columnLabel: { "401k_trad": "401k Trad" },
    deflate: (v: number) => v,
    ageLabel: (age: number) => `Age ${age}`,
    yearOfAge: (age: number) => 1960 + age,
    planPeople: [],
    planYearOf: (year: number) => ({ year, ages: [], label: String(year) }),
    yearText: (year: number) => String(year),
    primaryName: undefined,

    // View state
    projectionMode: "monteCarlo" as const,
    setProjectionMode: vi.fn(),
    runSettings: { numTrials: 1000, taxMode: "simple", unreadable: [] },
    updateSimulationRunSettings: { mutate: vi.fn() },
    dollarMode: "real",
    balanceView: "taxType",
    setBalanceView: vi.fn(),
    contributionView: "account",
    setContributionView: vi.fn(),
    showAllYears: false,
    setShowAllYears: vi.fn(),
    fanBandRange: "p25-p75",
    setFanBandRange: vi.fn(),
    showMethodology: false,
    setShowMethodology: vi.fn(),
    showAccumMethodology: false,
    setShowAccumMethodology: vi.fn(),
    showDecumMethodology: false,
    setShowDecumMethodology: vi.fn(),
    showValidation: false,
    setShowValidation: vi.fn(),
    showAssumptions: false,
    setShowAssumptions: vi.fn(),
    setPersonFilter: vi.fn(),
    updateInflationRisk: { mutate: vi.fn() },
    updateAssetClassOverrides: { mutate: vi.fn() },
    updateInflationOverrides: { mutate: vi.fn() },

    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// ProjectionHeroKpis
// ---------------------------------------------------------------------------

describe("ProjectionHeroKpis", () => {
  /** The view's run as `viewSimulation` gives it, for the hero and the chart. */
  const shown = (run: unknown) => ({ run, chartRun: run, inputs: undefined });
  const minResult = {
    projectionByYear: [
      {
        year: 2026,
        age: 36,
        allAccountsBalance: 500000,
        balanceByTaxType: {
          preTax: 300000,
          taxFree: 150000,
          hsa: 50000,
          afterTax: 0,
          afterTaxBasis: 0,
        },
        balanceByAccount: {},
        phase: "accumulation",
      },
      {
        year: 2055,
        age: 65,
        allAccountsBalance: 2000000,
        balanceByTaxType: {
          preTax: 1000000,
          taxFree: 700000,
          hsa: 300000,
          afterTax: 0,
          afterTaxBasis: 0,
        },
        balanceByAccount: {},
        phase: "decumulation",
      },
    ],
    retirementDepletionAge: null,
    retirementDepletionYear: null,
    sustainableWithdrawal: 80000,
  };

  /** The nest egg reading the main view words: $1,000,000 at 65 at fixed returns, and once a run
   *  is cached, its median $1,800,000 in today's dollars ($2,400,000 nominal). */
  const nestEgg = (ran = false) => {
    const range = (median: number) => ({ median, low: 1, high: 2 });
    const point = {
      age: 65,
      year: 2055,
      baseline: { today: 1_000_000, nominal: 1_300_000 },
      simulated: ran
        ? { today: range(1_800_000), nominal: range(2_400_000) }
        : null,
    };
    setQuery("projection.readings.getNestEgg", {
      simulated: ran ? { ranAt: RAN_AT } : { absent: "notRun" },
      atRetirement: point,
      atEnd: point,
      peak: {
        today: { year: 2050, balance: 1_700_000 },
        nominal: { year: 2052, balance: 2_200_000 },
      },
    });
  };
  const RAN_AT = "2026-12-13T11:48:00.000Z";
  beforeEach(() => nestEgg());

  it("words the main view's nest egg from the reading, in the page's dollars", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    const s = baseMockState({ result: minResult });
    const { unmount } = render(<ProjectionHeroKpis state={s} />);
    expect(screen.getByText("$1,000,000.00")).toBeInTheDocument();
    // The Peak Balance is the reading's too, in the shown dollars.
    expect(screen.getByText("$1,700,000.00")).toBeInTheDocument();
    unmount();
    const { unmount: nominal } = render(
      <ProjectionHeroKpis state={{ ...s, dollarMode: "nominal" }} />,
    );
    expect(screen.getByText("$2,200,000.00")).toBeInTheDocument();
    nominal();
    nestEgg(true);
    const run = {
      successRate: 0.9,
      budgetStabilityRate: 0.9,
      percentileBands: [],
      distributions: { failureAge: null, terminalBalance: { median: 0 } },
      medianEndBalance: 0,
      worstCase: { p5EndBalance: 0 },
      numTrials: 1000,
      today: { percentileBands: [], terminalBalance: { median: 0 } },
    };
    const ranOn = (computedAt: string) => ({
      ...s,
      mcQuery: { data: { result: run }, error: null },
      viewSimulation: {
        ...shown(run),
        inputs: { computedAt, preset: "default" },
      },
      simulationLoading: false,
    });
    const ran = ranOn(RAN_AT);
    // A reading of another run than the page shows leaves the page's own figures.
    const { unmount: other } = render(
      <ProjectionHeroKpis state={ranOn("2026-12-13T12:00:00.000Z")} />,
    );
    expect(screen.queryByText("$1,800,000.00")).toBeNull();
    other();
    const { unmount: gone } = render(<ProjectionHeroKpis state={ran} />);
    expect(screen.getAllByText("$1,800,000.00")).toHaveLength(2);
    gone();
    render(<ProjectionHeroKpis state={{ ...ran, dollarMode: "nominal" }} />);
    expect(screen.getAllByText("$2,400,000.00")).toHaveLength(2);
    expect(screen.getAllByText(/: \$1,300,000\.00/)).toHaveLength(2);
  });

  /** The plan verdict reading with the Simulation half given (not run when none). */
  const verdict = (
    simulated?: { successRate: number; tone: "green" | "red" },
    failure: { year: number; age: number; reason: "depleted" } | null = null,
  ) =>
    setQuery("projection.readings.getPlanVerdict", {
      baseline: { holds: failure === null, failure, endYear: 2055 },
      simulated: simulated
        ? { ...simulated, failure: null }
        : { absent: "notRun" },
    });

  it("renders deterministic hero when no MC data", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    verdict();
    const s = baseMockState({ result: minResult });
    render(<ProjectionHeroKpis state={s} />);
    expect(screen.getByText("Nest Egg at Retirement")).toBeInTheDocument();
    expect(screen.getByText("Peak Balance")).toBeInTheDocument();
    expect(screen.getByText("Funding Duration")).toBeInTheDocument();
    expect(screen.getByText(/Lasts/)).toBeInTheDocument();
  });

  it("names a retired household's balance for the year end, never as today's $ in either dollar view", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    verdict();
    const state = baseMockState({ result: minResult });
    for (const dollarMode of ["real", "nominal"]) {
      const { unmount } = render(
        <ProjectionHeroKpis
          state={{
            ...state,
            dollarMode,
            engineSettings: { ...state.engineSettings, retirementAge: 30 },
            yearOfAge: (age: number) => 1990 + age,
          }}
        />,
      );
      expect(screen.getByText("Investments at Year End")).toBeInTheDocument();
      expect(screen.getByText("In 2026")).toBeInTheDocument();
      expect(screen.queryByText(/today's \$/)).toBeNull();
      unmount();
    }
  });

  it("words Funding Duration from the reading's Projection half", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    verdict(undefined, { year: 2061, age: 71, reason: "depleted" });
    const yearText = (year: number) => `${year} (Alex ${year - 1990})`;
    render(
      <ProjectionHeroKpis
        state={baseMockState({ result: minResult, yearText })}
      />,
    );
    expect(screen.getByText("2061")).toHaveAttribute("title", "2061 (Alex 71)");
    expect(screen.getByText("Runs out then")).toBeInTheDocument();
  });

  it("returns null when result is null", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    const { container } = render(
      <ProjectionHeroKpis state={baseMockState()} />,
    );
    expect(container.innerHTML).toBe("");
  });

  it("renders MC hero when MC data available", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    const mcData = {
      result: {
        successRate: 0.92,
        percentileBands: [
          {
            age: 65,
            year: 2055,
            p5: 800000,
            p10: 1000000,
            p25: 1500000,
            p50: 2000000,
            p75: 2800000,
            p90: 3500000,
            p95: 4000000,
          },
        ],
        distributions: {
          failureAge: null,
          terminalBalance: { median: 1500000 },
        },
        medianEndBalance: 1500000,
        numTrials: 1000,
        // The page is in today's dollars ("real"): read per-trial-deflated.
        today: {
          percentileBands: [
            {
              age: 65,
              year: 2055,
              p5: 800000,
              p10: 1000000,
              p25: 1500000,
              p50: 2000000,
              p75: 2800000,
              p90: 3500000,
              p95: 4000000,
            },
          ],
          terminalBalance: { median: 1500000 },
        },
      },
    };
    const s = baseMockState({
      result: minResult,
      mcQuery: { data: mcData, error: null },
      viewSimulation: shown(mcData.result),
      simulationLoading: false,
    });
    // The main view's ring waits for the reading to hold the run, then words it.
    verdict();
    const { unmount } = render(<ProjectionHeroKpis state={s} />);
    expect(screen.queryByText("92%")).not.toBeInTheDocument();
    unmount();
    verdict({ successRate: 0.92, tone: "green" });
    render(<ProjectionHeroKpis state={s} />);
    expect(screen.getByText("92%")).toBeInTheDocument();
    // Labels post v0.5.1 rename — was "Success Rate" / "End Balance" before.
    // Tailwind's uppercase class styles the display but leaves the DOM text
    // as-authored, so assertions use title case.
    expect(screen.getByText("Investment Survival")).toBeInTheDocument();
    expect(screen.getByText("End Balance")).toBeInTheDocument();
  });

  it("colours each ring by the Simulation rate tones", async () => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    const mcData = {
      result: {
        successRate: 0.6,
        budgetStabilityRate: 0.95,
        percentileBands: [],
        distributions: { failureAge: null, terminalBalance: { median: 0 } },
        medianEndBalance: 0,
        numTrials: 1000,
        today: { percentileBands: [], terminalBalance: { median: 0 } },
      },
    };
    const s = baseMockState({
      result: minResult,
      mcQuery: { data: mcData, error: null },
      viewSimulation: shown(mcData.result),
      simulationLoading: false,
    });
    verdict({ successRate: 0.6, tone: "red" });
    render(<ProjectionHeroKpis state={s} />);
    // Below 0.75 is red, from 0.75 amber, from 0.90 green (simulationRateTone).
    expect(screen.getByText("60%")).toHaveClass("text-red-700");
    expect(screen.getByText("95%")).toHaveClass("text-green-700");
    // One stability ring, against the budget.
    expect(screen.getAllByText(/^vs /).map((e) => e.textContent)).toEqual([
      "vs budget",
    ]);
  });

  // The default view's baseline is the main projection; the Coast FIRE views show their own
  // Simulation's line. Both grow at the growth rate table.
  const band = { age: 65, year: 2055, p5: 1, p10: 2, p25: 3, p50: 4 };
  const altRun = {
    successRate: 0.9,
    percentileBands: [{ ...band, p75: 5, p90: 6, p95: 7 }],
    distributions: { failureAge: null, terminalBalance: { median: 0 } },
    medianEndBalance: 0,
    numTrials: 1000,
    today: {
      percentileBands: [{ ...band, p75: 5, p90: 6, p95: 7 }],
      terminalBalance: { median: 0 },
    },
    deterministicProjection: minResult,
  };
  it.each([
    ["baseline", "no run", null],
    ["coastFireCustom", "its run", altRun],
    ["coastFire", "its run", altRun],
    ["coastFireToday", "its run", altRun],
  ])(
    "the %s view with %s names its fixed-return figure the Fixed-return plan's",
    async (view, _run, alt) => {
      const { ProjectionHeroKpis } =
        await import("@/components/retirement-projection/projection-hero-kpis");
      const s = baseMockState({
        result: minResult,
        mcQuery: { data: { result: altRun }, error: null },
        viewSimulation: { ...shown(altRun), readsOwn: alt !== null },
        projectionView: view,
      });
      render(<ProjectionHeroKpis state={s} />);
      // Both cards, Nest Egg and End Balance.
      expect(
        screen.getAllByText(/^Fixed-return plan(: \$| in |$)/),
      ).toHaveLength(2);
    },
  );

  // Every view with its own Simulation run reads only that run: until it is
  // here, the hero never shows the main run's rate, median or range.
  const mainRun = { ...altRun, successRate: 0.42 };
  const ownRunViews: ProjectionView[] = [
    "coastFire",
    "coastFireToday",
    "coastFireCustom",
  ];
  it.each(ownRunViews)("the %s view never reads the main run", async (view) => {
    const { ProjectionHeroKpis } =
      await import("@/components/retirement-projection/projection-hero-kpis");
    const main = { result: mainRun };
    const picked = (own: typeof altRun | undefined) =>
      viewSimulation(view, own, {
        run: mainRun,
        chartRun: mainRun,
        chartRunIsPreview: false,
        inputs: undefined,
      });
    const { unmount } = render(
      <ProjectionHeroKpis
        state={baseMockState({
          result: minResult,
          mcQuery: { data: main, error: null },
          viewSimulation: picked(undefined),
          projectionView: view,
        })}
      />,
    );
    expect(screen.queryByText("42%")).not.toBeInTheDocument();
    expect(screen.queryByText("Investment Survival")).not.toBeInTheDocument();
    unmount();
    render(
      <ProjectionHeroKpis
        state={baseMockState({
          result: minResult,
          mcQuery: { data: main, error: null },
          viewSimulation: picked(altRun),
          projectionView: view,
        })}
      />,
    );
    expect(screen.getByText("90%")).toBeInTheDocument();
    expect(screen.queryByText("42%")).not.toBeInTheDocument();
  });

  // The range names the glide path of the run it comes from, never the main run's:
  // Coast FIRE's own runs carry no inputs.
  const mainPreset = { preset: "aggressive" };
  it.each([
    ["baseline", mainPreset, /More stocks glide path/],
    ["coastFire", undefined, null],
  ])(
    "the %s view's range names only its own run's glide path",
    async (view, inputs, shown) => {
      const { ProjectionHeroKpis } =
        await import("@/components/retirement-projection/projection-hero-kpis");
      verdict({ successRate: 0.9, tone: "green" });
      render(
        <ProjectionHeroKpis
          state={baseMockState({
            result: minResult,
            mcQuery: {
              data: { result: mainRun, simulationInputs: mainPreset },
              error: null,
            },
            projectionView: view,
            viewSimulation: {
              run: altRun,
              chartRun: altRun,
              inputs,
              readsOwn: view !== "baseline",
            },
          })}
        />,
      );
      expect(screen.getByText("90%")).toBeInTheDocument();
      if (shown) expect(screen.getByText(shown)).toBeInTheDocument();
      else expect(screen.queryByText(/ glide path$/)).not.toBeInTheDocument();
    },
  );
});

// ---------------------------------------------------------------------------
// ProjectionChartSkeleton
// ---------------------------------------------------------------------------

describe("ProjectionChartSkeleton", () => {
  it("renders loading state", async () => {
    const { ProjectionChartSkeleton } =
      await import("@/components/retirement-projection/projection-chart-skeleton");
    render(<ProjectionChartSkeleton phase="simulation" />);
    expect(screen.getByText("Balance Projection")).toBeInTheDocument();
    expect(screen.getByText(/Simulating/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// ProjectionChart
// ---------------------------------------------------------------------------

describe("ProjectionChart", () => {
  const chartResult = {
    projectionByYear: Array.from({ length: 10 }, (_, i) => ({
      year: 2026 + i,
      age: 36 + i,
      allAccountsBalance: 500000 + i * 50000,
      balanceByTaxType: {
        preTax: 300000 + i * 30000,
        taxFree: 150000 + i * 15000,
        hsa: 50000 + i * 5000,
        afterTax: 0,
        afterTaxBasis: 0,
      },
      balanceByAccount: {},
      phase: "accumulation",
    })),
    retirementDepletionAge: null,
    retirementDepletionYear: null,
  };

  it("returns null when result is null", async () => {
    const { ProjectionChart } =
      await import("@/components/retirement-projection/projection-chart");
    const { container } = render(<ProjectionChart state={baseMockState()} />);
    expect(container.innerHTML).toBe("");
  });

  it("renders chart with title", async () => {
    const { ProjectionChart } =
      await import("@/components/retirement-projection/projection-chart");
    const s = baseMockState({ result: chartResult });
    render(<ProjectionChart state={s} />);
    expect(screen.getByText("Balance Projection")).toBeInTheDocument();
    expect(screen.getByTestId("responsive-container")).toBeInTheDocument();
  });

  it("shows person filter name when filtered", async () => {
    const { ProjectionChart } =
      await import("@/components/retirement-projection/projection-chart");
    const s = baseMockState({
      result: chartResult,
      isPersonFiltered: true,
      personFilterName: "Alice",
    });
    render(<ProjectionChart state={s} />);
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  it("the legend names a raise once, however many years have one", async () => {
    const { ProjectionChart } =
      await import("@/components/retirement-projection/projection-chart");
    const result = {
      ...chartResult,
      projectionByYear: chartResult.projectionByYear.map((year, i) => ({
        ...year,
        phase: i < 5 ? "accumulation" : "decumulation",
        strategyAction: i < 6 ? null : "increase",
        ssIncome: 0,
        totalWithdrawal: 40_000,
        rmdAmount: 0,
        rmdExcessAmount: 0,
        reinvested: { rmd: 0, socialSecurity: 0 },
      })),
    };
    render(<ProjectionChart state={baseMockState({ result })} />);
    const marks = screen
      .getAllByTestId("chart-mark")
      .filter((mark) => mark.textContent === "▲");
    expect(marks).toHaveLength(4);
    expect(screen.getAllByText(/raise/)).toHaveLength(1);
  });

  describe("Example runs", () => {
    const bands = new Map(
      chartResult.projectionByYear.map(({ year }, i) => {
        const p = (base: number) => base + i * 10_000;
        return [
          year,
          {
            year,
            age: 36 + i,
            ...{ p5: p(1), p10: p(2), p25: p(3), p50: p(4) },
            ...{ p75: p(5), p90: p(6), p95: p(7), mean: p(4) },
            exampleRuns: { low: p(2), middle: p(4), high: p(6) },
          },
        ];
      }),
    );
    const runLabels = [
      "Example run: near the bottom tenth",
      "Example run: ends in the middle",
      "Example run: near the top tenth",
    ];
    const renderChart = async (showExampleRuns: boolean) => {
      const { ProjectionChart } =
        await import("@/components/retirement-projection/projection-chart");
      render(
        <ProjectionChart
          state={baseMockState({
            result: chartResult,
            simulationBandsByYear: bands,
            showExampleRuns,
          })}
        />,
      );
    };

    it("on: the legend names the three runs in place of the Simulation median", async () => {
      await renderChart(true);
      for (const label of runLabels)
        expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
      expect(screen.queryByText("Sim. median")).not.toBeInTheDocument();
    });

    it("off: the median leads and no run is drawn", async () => {
      await renderChart(false);
      for (const label of runLabels)
        expect(screen.queryByText(label)).not.toBeInTheDocument();
      expect(screen.getByText("Sim. median")).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// McResultsSection
// ---------------------------------------------------------------------------

describe("McResultsSection", () => {
  it("returns null when not in MC mode", async () => {
    const { McResultsSection } =
      await import("@/components/retirement-projection/simulation/projection-mc-results");
    const { container } = render(
      <McResultsSection
        state={baseMockState({ projectionMode: "deterministic" })}
      />,
    );
    expect(container.innerHTML).toBe("");
  });

  const engineResult = { projectionByYear: [] };

  it.each([
    ["the Simulation", { result: engineResult, simulationLoading: true }],
    ["the engine", { result: null, simulationLoading: false }],
  ])(
    "holds the bar's loaded height while %s loads (spinner is in ProjectionLoader)",
    async (_, loading) => {
      const { McResultsSection } =
        await import("@/components/retirement-projection/simulation/projection-mc-results");
      const s = baseMockState({ projectionMode: "monteCarlo", ...loading });
      const { container } = render(<McResultsSection state={s} />);
      const blank = container.querySelector<HTMLElement>(".space-y-3 > div");
      expect(blank?.style.height).toBe(
        `${HELD_HEIGHT_PX.retirementSimulationBar}px`,
      );
      expect(screen.queryByText(/simulations/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/No simulation data/)).not.toBeInTheDocument();
    },
  );

  it.each([
    ["the main run", "baseline", "mcQuery"],
    ["the run that stops saving today", "coastFireToday", "todayRunQuery"],
  ])(
    "says %s failed, and Retry runs it again",
    async (_, projectionView, failed) => {
      const { McResultsSection } =
        await import("@/components/retirement-projection/simulation/projection-mc-results");
      const refetch = vi.fn();
      const s = baseMockState({
        projectionMode: "monteCarlo",
        projectionView,
        mcQuery: { data: null, error: null, isLoading: false },
        [failed]: {
          data: null,
          error: new Error("network error"),
          isLoading: false,
          refetch,
        },
      });
      render(<McResultsSection state={s} />);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't load the Simulation. Try again.",
      );
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      expect(refetch).toHaveBeenCalledTimes(1);
    },
  );

  it("shows no-data message when no MC results", async () => {
    const { McResultsSection } =
      await import("@/components/retirement-projection/simulation/projection-mc-results");
    const s = baseMockState({
      projectionMode: "monteCarlo",
      result: engineResult,
      mcQuery: { data: null, error: null },
    });
    render(<McResultsSection state={s} />);
    expect(screen.getByText(/No simulation data/)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// PrintLinks
// ---------------------------------------------------------------------------

describe("PrintLinks", () => {
  const report = {
    reportMode: "basic",
    gateFailure: null,
    setGateFailure: vi.fn(),
    handlePrint: vi.fn(),
    handlePrintAdvisor: vi.fn(),
  };
  async function renderControls(state: ReturnType<typeof baseMockState>) {
    const { PrintLinks } =
      await import("@/components/retirement-projection/projection-card/print-links");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<PrintLinks state={state} report={report as any} />);
  }

  it("holds the print row, disabled, while the engine loads", async () => {
    await renderControls(
      baseMockState({ engineQuery: { isLoading: true, error: null } }),
    );
    expect(screen.getByText("Print Chart & Table")).toBeDisabled();
    expect(screen.getByText("Print Full Report")).toBeDisabled();
  });

  it("enables the print row once there is a result", async () => {
    await renderControls(baseMockState({ result: { projectionByYear: [] } }));
    expect(screen.getByText("Print Chart & Table")).toBeEnabled();
  });

  it("shows no print row with no result and no engine load", async () => {
    await renderControls(baseMockState());
    expect(screen.queryByText("Print Full Report")).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// ProjectionResults: the page's top order
// ---------------------------------------------------------------------------

describe("ProjectionResults", () => {
  const report = { reportMode: "basic", handlePrint: vi.fn() };
  const couple = [
    { id: 1, name: "Maya" },
    { id: 2, name: "Jonah" },
  ];
  const picks = {
    profile: "Baseline",
    retire: "Maya 62, Jonah 60",
    snapshot: null as string | null,
  };
  const onToggleAdjust = vi.fn();
  async function renderResults(
    state: ReturnType<typeof baseMockState>,
    given: {
      open?: boolean;
      snapshot?: string;
      dollarMode?: "real" | "nominal";
      people?: typeof couple;
    } = {},
  ) {
    const { ProjectionResults } =
      await import("@/components/retirement-projection/projection-card/projection-results");
    return render(
      <ProjectionResults
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        report={report as any}
        state={state}
        people={given.people ?? couple}
        dollarMode={given.dollarMode ?? "real"}
        setDollarMode={vi.fn()}
        savedSettings={<div data-testid="saved-settings" />}
        savedPicks={{ ...picks, snapshot: given.snapshot ?? null }}
        adjustOpen={given.open ?? false}
        onToggleAdjust={onToggleAdjust}
      />,
    );
  }
  /** The showing line's facts, as read out. */
  const facts = () =>
    screen.getAllByRole("definition").map((dd) => ({
      fact: dd.parentElement!.textContent,
      marked: dd.className.includes("bg-amber-100"),
    }));
  const loading = { engineQuery: { isLoading: true, error: null } };

  it("puts the headline cards first, then what is showing, then the chart; the settings wait behind Adjust", async () => {
    const { container } = await renderResults(baseMockState(loading));
    const parts = [...container.firstElementChild!.children];
    expect(parts[0]?.textContent).not.toContain("Print");
    const adjust = screen.getByRole("button", { name: "Adjust" });
    expect(parts[1]).toContainElement(adjust);
    expect(adjust).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("saved-settings")).not.toBeInTheDocument();
    expect(parts.at(-1)?.textContent).toContain("Print Chart & Table");
    fireEvent.click(adjust);
    expect(onToggleAdjust).toHaveBeenCalledOnce();
  });

  it("open, Adjust shows the settings right after its button", async () => {
    const { container } = await renderResults(baseMockState(loading), {
      open: true,
    });
    const parts = [...container.firstElementChild!.children];
    expect(screen.getByRole("button", { name: "Adjust" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(parts[2]).toBe(screen.getByTestId("saved-settings"));
  });

  it("keeps the line and the settings when the engine has no result to show", async () => {
    await renderResults(baseMockState(), { open: true });
    expect(screen.getByTestId("saved-settings")).toBeInTheDocument();
    expect(facts().length).toBeGreaterThan(0);
    expect(screen.queryByText("Print Full Report")).not.toBeInTheDocument();
  });

  it("says what the page shows, with nothing marked at the usual choices", async () => {
    await renderResults(baseMockState());
    expect(facts()).toEqual([
      { fact: "Profile Baseline", marked: false },
      { fact: "Retire Maya 62, Jonah 60", marked: false },
      { fact: "Stop saving At retirement", marked: false },
      { fact: "View Joint", marked: false },
      { fact: "Dollars Today's $", marked: false },
    ]);
  });

  it("marks each choice that isn't the usual one", async () => {
    await renderResults(
      baseMockState({
        projectionView: "coastFireToday",
        isPersonFiltered: true,
        personFilterName: "Maya",
      }),
      { snapshot: "2026-09-30", dollarMode: "nominal" },
    );
    expect(facts().filter((f) => f.marked)).toEqual([
      { fact: "Stop saving Today", marked: true },
      { fact: "View Maya", marked: true },
      { fact: "Dollars Future $", marked: true },
      { fact: "Portfolio Snapshot 2026-09-30", marked: true },
    ]);
  });

  it("names no View for one person", async () => {
    await renderResults(baseMockState(), { people: [couple[0]!] });
    expect(facts().map((f) => f.fact)).not.toContain("View Joint");
  });

  it("shows the unreadable Trials note with Adjust closed", async () => {
    await renderResults(
      baseMockState({
        runSettings: {
          numTrials: 1000,
          taxMode: "simple",
          unreadable: ["numTrials"],
        },
      }),
    );
    expect(screen.getByText(/can't read the saved Trials/)).toBeInTheDocument();
  });
});
