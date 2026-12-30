import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ComponentProps } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { WithdrawalComparisonCard } from "@/components/retirement-projection/withdrawal-comparison";
import { SK_SIMULATION_RUN_SETTINGS } from "@/lib/constants/settings-keys";
import { resetTrpcMock, setQuery, setQueryState } from "../trpc-mock";

// Smoke test for WithdrawalComparisonCard. Follows the leaf-component smoke
// pattern used elsewhere (e.g. networth-sections-smoke.test.tsx): mock
// HelpTip/StrategyGuideButton (noisy) and recharts (heavy, canvas-less in
// happy-dom).

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/components/retirement/strategy-guide-panel", () => ({
  StrategyGuideButton: () => null,
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  LineChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="line-chart">{children}</div>
  ),
  Line: ({ name }: { name?: string }) => <div data-testid="line">{name}</div>,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

const ANALYZE = "projection.computeStrategyAnalysis";

type CardProps = ComponentProps<typeof WithdrawalComparisonCard>;
type Comparison = CardProps["comparison"];

const strategies: Comparison["strategies"] = [
  {
    strategy: "fixed",
    label: "Fixed Withdrawal",
    shortLabel: "Fixed",
    failureAge: null,
    failureYear: null,
    failureReason: null,
    year1Spending: 52000,
    avgAnnualSpending: 53000,
    year1Withdrawal: 40000,
    avgAnnualWithdrawal: 41000,
    minAnnualWithdrawal: 38000,
    maxAnnualWithdrawal: 44000,
    endRetirementBalance: 500000,
    legacyAmount: 500000,
    successRate: 0.95,
    budgetStabilityRate: 0.85,
    yearByYear: [
      {
        age: 65,
        year: 2045,
        withdrawal: 40000,
        spending: 40000,
        yearlyWithdrawal: 40000,
        yearlySpending: 40000,
        retirementBalance: 900000,
      },
      {
        age: 66,
        year: 2046,
        withdrawal: 41000,
        spending: 41000,
        yearlyWithdrawal: 41000,
        yearlySpending: 41000,
        retirementBalance: 870000,
      },
    ],
  },
  {
    strategy: "guyton_klinger",
    label: "Guyton-Klinger Guardrails",
    shortLabel: "Guardrails",
    failureAge: 88,
    failureYear: 2068,
    failureReason: "depleted" as const,
    year1Spending: 54000,
    avgAnnualSpending: 55000,
    year1Withdrawal: 42000,
    avgAnnualWithdrawal: 40000,
    minAnnualWithdrawal: 30000,
    maxAnnualWithdrawal: 48000,
    endRetirementBalance: 0,
    legacyAmount: 0,
    successRate: 0.6,
    budgetStabilityRate: null,
    yearByYear: [
      {
        age: 65,
        year: 2045,
        withdrawal: 42000,
        spending: 42000,
        yearlyWithdrawal: 42000,
        yearlySpending: 42000,
        retirementBalance: 850000,
      },
    ],
  },
];

function baseProps({
  strategies: comparedStrategies = strategies,
  notes = [],
  ...overrides
}: Partial<CardProps> &
  Partial<Pick<Comparison, "strategies" | "notes">> = {}) {
  return {
    comparison: {
      strategies: comparedStrategies,
      activeStrategy: "fixed",
      presetLabel: "",
      presetKey: "default" as const,
      notConfigured: null,
      retirementAge: 65,
      notes,
      planStart: { year: 2045, yearShareLeft: 1 },
      run: { numTrials: 1000, taxMode: "advanced" },
    },
    dollarMode: "nominal" as const,
    people: [
      { name: "Alex", birthYear: 1980 },
      { name: "Sam", birthYear: 1984 },
    ],
    onDollarModeChange: vi.fn(),
    annualInflation: 0.03,
    ...overrides,
  } satisfies CardProps;
}

describe("WithdrawalComparisonCard", () => {
  beforeEach(() => {
    resetTrpcMock();
  });

  it("renders nothing when there are no strategies", () => {
    const { container } = render(
      <WithdrawalComparisonCard {...baseProps({ strategies: [] })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders without crashing and shows a row per strategy", () => {
    render(<WithdrawalComparisonCard {...baseProps()} />);
    expect(
      screen.getByText("Withdrawal Strategy Comparison"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Fixed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Guardrails").length).toBeGreaterThan(0);
    expect(screen.getByText("(active)")).toBeInTheDocument();
  });

  it("shows 'Never' for a strategy with no depletion age and the age for one that has it", () => {
    render(<WithdrawalComparisonCard {...baseProps()} />);
    expect(screen.getByText("Never")).toBeInTheDocument();
    expect(screen.getByText("2068")).toHaveAttribute(
      "title",
      "2068 (Alex 88, Sam 84): Retirement money runs out",
    );
  });

  it("shows what the runs left out in an amber box, as the Simulation shows its warnings", () => {
    const note =
      'Future Plan is saved as account type "future_type", which this version doesn\'t know, so the projection and Tax Buckets leave out its $40,000. Update Ledgr or change its account type.';
    render(<WithdrawalComparisonCard {...baseProps({ notes: [note] })} />);
    expect(
      screen.getByText(note).parentElement!.parentElement!.className,
    ).toContain("bg-amber-50");
  });

  it("shows one stability column, against the budget, with an em dash for a null rate", () => {
    render(<WithdrawalComparisonCard {...baseProps()} />);
    expect(screen.getAllByText(/^Stab\./).map((h) => h.textContent)).toEqual([
      "Stab. (Budget)",
    ]);
    // Guardrails row has a null budgetStabilityRate.
    expect(screen.getAllByText("—")).toHaveLength(1);
  });

  it("toggles the chart metric between Investment Balance and Annual Withdrawal", () => {
    render(<WithdrawalComparisonCard {...baseProps()} />);
    const metric = (name: string) => screen.getByRole("radio", { name });
    expect(metric("Investment Balance")).toBeChecked();
    fireEvent.click(metric("Annual Withdrawal"));
    expect(metric("Annual Withdrawal")).toBeChecked();
    expect(metric("Investment Balance")).not.toBeChecked();
  });

  it("deflates Today's $ from the comparison's as-of year, not the clock's", () => {
    // As of 2045, a 2045 figure is already in today's dollars.
    render(<WithdrawalComparisonCard {...baseProps({ dollarMode: "real" })} />);
    expect(screen.getAllByText("$40,000.00").length).toBeGreaterThan(0);
  });

  it("calls onDollarModeChange when switching Today's $/Future $ toggle", () => {
    const onDollarModeChange = vi.fn();
    render(<WithdrawalComparisonCard {...baseProps({ onDollarModeChange })} />);
    fireEvent.click(screen.getByText("Future $"));
    expect(onDollarModeChange).toHaveBeenCalledWith("nominal");
  });

  it("opt-in analyzer: shows the 'Analyze My Strategy' button, then loading, then recommendations", () => {
    const { rerender } = render(
      <WithdrawalComparisonCard
        {...baseProps({ analyzerInput: { snapshotId: 1 } })}
      />,
    );
    expect(screen.getByText("Analyze My Strategy →")).toBeInTheDocument();

    setQueryState(ANALYZE, { isLoading: true });
    fireEvent.click(screen.getByText("Analyze My Strategy →"));
    rerender(
      <WithdrawalComparisonCard
        {...baseProps({ analyzerInput: { snapshotId: 1 } })}
      />,
    );
    expect(
      screen.getByText("Running scenario analysis..."),
    ).toBeInTheDocument();

    setQueryState(ANALYZE, { isLoading: false, isError: false });
    setQuery(ANALYZE, {
      strategyLabel: "Fixed Withdrawal",
      baseline: { successRate: 0.9, stabilityRate: 0.8 },
      run: { numTrials: 1000, taxMode: "advanced" },
      recommendations: [
        {
          label: "Withdrawal Rate",
          currentValue: "4%",
          adjustedValue: "3.5%",
          successRate: 0.95,
          successDelta: 0.05,
          stabilityRate: 0.85,
          stabilityDelta: 0.05,
        },
      ],
    });
    rerender(
      <WithdrawalComparisonCard
        {...baseProps({ analyzerInput: { snapshotId: 1 } })}
      />,
    );
    expect(
      screen.getByText("Strategy Analysis — Fixed Withdrawal"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Withdrawal Rate: 4% → 3.5%/)).toBeInTheDocument();
    expect(
      screen.getByText(/1,000 trials each, Advanced Tax Mode\.$/),
    ).toBeInTheDocument();
  });

  it("says the trials and Tax Mode the comparison ran", () => {
    render(<WithdrawalComparisonCard {...baseProps()} />);
    expect(
      screen.getByText(
        /· Success % via simulation, 1,000 trials each, Advanced Tax Mode$/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Success")).toHaveAttribute(
      "title",
      "Every retirement year funded through the end of the projection (1,000 trials each, Advanced Tax Mode)",
    );
  });

  it("names the Tax Mode its own response ran in, whatever the settings query holds", () => {
    // A stale settings read says Simple; the response ran on Advanced.
    setQuery("settings.appSettings.list", [
      { key: SK_SIMULATION_RUN_SETTINGS, value: { taxMode: "simple" } },
    ]);
    const props = baseProps({ analyzerInput: { snapshotId: 1 } });
    const { rerender } = render(<WithdrawalComparisonCard {...props} />);
    expect(
      screen.getByText(
        /· Success % via simulation, 1,000 trials each, Advanced Tax Mode$/,
      ),
    ).toBeInTheDocument();

    const simple = {
      ...props.comparison,
      run: { numTrials: 1000, taxMode: "simple" as const },
    };
    rerender(<WithdrawalComparisonCard {...props} comparison={simple} />);
    expect(
      screen.getByText(
        /· Success % via simulation, 1,000 trials each, Simple Tax Mode$/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Success")).toHaveAttribute(
      "title",
      "Every retirement year funded through the end of the projection (1,000 trials each, Simple Tax Mode)",
    );

    // The analysis names its own run, not the comparison's or the settings'.
    setQuery(ANALYZE, {
      strategyLabel: "Fixed Withdrawal",
      diagnosis: null,
      baseline: { successRate: 0.9, stabilityRate: 0.8 },
      run: { numTrials: 1000, taxMode: "advanced" },
      recommendations: [
        {
          label: "Withdrawal Rate",
          currentValue: "4%",
          adjustedValue: "3.5%",
          successRate: 0.95,
          successDelta: 0.05,
          stabilityRate: 0.85,
          stabilityDelta: 0.05,
        },
      ],
    });
    fireEvent.click(screen.getByText("Analyze My Strategy →"));
    expect(
      screen.getByText(/1,000 trials each, Advanced Tax Mode\.$/),
    ).toBeInTheDocument();
  });

  it("prints a success rate below the bar rounded down, in the table and the analyzer", () => {
    const [fixed, guardrails] = strategies;
    render(
      <WithdrawalComparisonCard
        {...baseProps({
          strategies: [{ ...fixed!, successRate: 0.896 }, guardrails!],
          analyzerInput: { snapshotId: 1 },
        })}
      />,
    );
    expect(screen.getByText("89%")).toBeInTheDocument();
    setQuery(ANALYZE, {
      strategyLabel: "Fixed Withdrawal",
      diagnosis: null,
      baseline: { successRate: 0.896, stabilityRate: 0.8 },
      run: { numTrials: 1000, taxMode: "advanced" },
      recommendations: [
        {
          label: "Withdrawal Rate",
          currentValue: "4%",
          adjustedValue: "3.5%",
          successRate: 0.899,
          successDelta: 0.003,
          stabilityRate: 0.85,
          stabilityDelta: 0.05,
        },
      ],
    });
    fireEvent.click(screen.getByText("Analyze My Strategy →"));
    expect(
      screen.getByText(/Current settings: 89% success/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Success: 89%/)).toBeInTheDocument();
  });

  it("with no person or retirement settings, says what is missing, not that no change helps", () => {
    setQuery(ANALYZE, {
      strategyLabel: "",
      diagnosis: null,
      baseline: null,
      recommendations: [],
    });
    render(
      <WithdrawalComparisonCard
        {...baseProps({ analyzerInput: { snapshotId: 1 } })}
      />,
    );
    fireEvent.click(screen.getByText("Analyze My Strategy →"));
    expect(
      screen.getByText(
        "Add a person and configure retirement settings to analyze your strategy.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/meaningful improvement/)).toBeNull();
  });

  it("names the meaningful change when no lever clears it", () => {
    setQuery(ANALYZE, {
      strategyLabel: "Fixed Withdrawal",
      diagnosis: "healthy",
      baseline: { successRate: 0.95, stabilityRate: 0.9 },
      recommendations: [],
    });
    render(
      <WithdrawalComparisonCard
        {...baseProps({ analyzerInput: { snapshotId: 1 } })}
      />,
    );
    fireEvent.click(screen.getByText("Analyze My Strategy →"));
    expect(
      screen.getByText(
        /no single parameter change produces a meaningful improvement \(>2pp\)/,
      ),
    ).toBeInTheDocument();
  });
});
