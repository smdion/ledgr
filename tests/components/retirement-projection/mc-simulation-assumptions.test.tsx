/**
 * SimulationAssumptions: its strategy rows show only what the strategy reads, and its edits
 * save what was typed.
 */
import { describe, it, expect, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { SimulationAssumptions } from "@/components/retirement-projection/simulation/mc-simulation-assumptions";
import { InflationRiskRow } from "@/components/retirement-projection/simulation/mc-scenario-inputs";
import { useSimulationAssumptionDrafts } from "@/components/retirement-projection/simulation/use-simulation-assumption-drafts";
import { CLASS_FORECAST_SOURCE } from "@/lib/config/class-forecasts";
import { ANCHOR_RATE_TIP } from "@/lib/config/display-labels/withdrawal";
import type {
  AssetClassOverride,
  SimulationInputs,
} from "@/components/retirement-projection/simulation/mc-simulation-types";

type SaveAssetClassChanges = (changes: AssetClassOverride[] | null) => void;

// HelpTip needs a Radix TooltipProvider ancestor this component doesn't
// supply on its own — stub it to render `text` as a queryable title, same
// pattern as overrides-panel.test.tsx / projection-splits.test.tsx.
vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text?: string }) => (
    <span data-testid="help-tip" title={text} />
  ),
}));

// A run whose first year is 2020, at age 45 (baseInputs' current age).
const FIRST_BAND = { year: 2020, age: 45 };
const PEOPLE = [
  { name: "Alex", birthYear: 1975 },
  { name: "Sam", birthYear: 1979 },
];

function baseInputs(
  overrides: Partial<SimulationInputs> = {},
): SimulationInputs {
  return {
    seed: 42,
    computedAt: null,
    withdrawalStrategy: "fixed",
    guardrails: null,
    currentAge: 45,
    retirementAge: 65,
    endAge: 95,
    startingBalance: 500000,
    annualContributions: 20000,
    annualExpenses: 60000,
    retirementBudget: 48000,
    inflationRate: 0.025,
    salary: 150000,
    assetClasses: [
      {
        id: 1,
        name: "US Stock",
        meanReturn: 0.08,
        compoundedReturn: 0.0697,
        compoundedWithInflation: 0.0964,
        stdDev: 0.15,
      },
    ],
    currentAllocation: { 1: 1 },
    lifetimeMedianRate: 0.06,
    glidePathAges: [45],
    glidePath: [{ age: 45, allocations: { 1: 1 } }],
    preset: "default",
    presetLabel: "Default",
    presetDescription: "Baseline assumptions",
    returns: { source: "history" as const, unusedBecause: null },
    blendedReturn: 0.08,
    blendedMedianRate: 0.075,
    blendedVol: 0.15,
    inflationRisk: { stdDev: 0.01 },
    spendingRaiseRate: 0.03,
    spendingRaiseSet: true,
    taxMode: "simple",
    hasAssetClassOverrides: false,
    classFigures: { published: CLASS_FORECAST_SOURCE, own: [] },
    correlations: [],
    correlationSources: { history: "1961 to 2026", estimate: false, own: [] },
    ...overrides,
  };
}

describe("SimulationAssumptions — today's growth", () => {
  it("gives the yearly average, and the rate the page's Growth today shows", () => {
    const { container } = render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({})}
        numTrials={200}
        people={PEOPLE}
      />,
    );
    expect(container).toHaveTextContent(
      "the yearly average growth today is 8.0% with 15.0% yearly swings, so a typical run grows 7.50% a year: the page's “Growth today”.",
    );
  });
});

describe("SimulationAssumptions — the budgets", () => {
  it("shows the Retirement budget beside the working years' one, set as an amount or not", () => {
    for (const decumulationExpenseOverride of [undefined, 48000]) {
      const { unmount } = render(
        <SimulationAssumptions
          firstBand={FIRST_BAND}
          inputs={baseInputs({ decumulationExpenseOverride })}
          numTrials={200}
          people={PEOPLE}
        />,
      );
      const working = screen.getByText("Budget (working years)").parentElement!;
      expect(working).toHaveTextContent("Budget (working years)$60,000");
      expect(working.nextElementSibling).toHaveTextContent(
        "Retirement budget$48,000",
      );
      unmount();
    }
  });
});

describe("SimulationAssumptions — the strategy's rows", () => {
  it.each(["guyton_klinger", "constant_percentage", "rmd_spending", "fixed"])(
    "%s: no row for the saved withdrawal rate, which no strategy reads",
    (withdrawalStrategy) => {
      render(
        <SimulationAssumptions
          firstBand={FIRST_BAND}
          inputs={baseInputs({ withdrawalStrategy })}
          numTrials={200}
          people={PEOPLE}
        />,
      );
      expect(screen.queryByText(/Withdrawal Rate/i)).toBeNull();
    },
  );

  it("the strategy's row says where its settings are", () => {
    render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({ withdrawalStrategy: "constant_percentage" })}
        numTrials={200}
        people={PEOPLE}
      />,
    );
    expect(
      screen.getByTitle(/Its settings are on Profiles → Retirement\.$/),
    ).toBeInTheDocument();
  });

  it("a stored key no strategy has reads as Fixed, the strategy it runs as", () => {
    render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({ withdrawalStrategy: "retired_strategy" })}
        numTrials={200}
        people={PEOPLE}
      />,
    );
    expect(screen.queryByText("Spending Strategy")).not.toBeInTheDocument();
  });
});

describe("SimulationAssumptions — the anchor rate under Guardrails", () => {
  it("shows the runs' anchor range as the Anchor rate", () => {
    render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({
          withdrawalStrategy: "guyton_klinger",
          gkAnchorRange: { p25: 0.035, p75: 0.045 },
        })}
        numTrials={200}
        people={PEOPLE}
      />,
    );
    expect(screen.getByText("Anchor rate")).toBeInTheDocument();
    expect(screen.getByText("3.5% – 4.5%")).toBeInTheDocument();
    expect(
      screen.getByTitle((title) => title.startsWith(ANCHOR_RATE_TIP)),
    ).toBeInTheDocument();
  });
});

describe("SimulationAssumptions — the Spending raise in the Stochastic Inflation tip", () => {
  it.each([
    [true, /moves with it: 3\.0% a year \(in place of inflation\)\./],
    [false, /moves with it: Follow inflation\./],
  ])("raise set %s", (spendingRaiseSet, text) => {
    render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({ spendingRaiseSet })}
        numTrials={200}
        people={PEOPLE}
      />,
    );
    expect(screen.getByTitle(text)).toBeInTheDocument();
  });

  it.each([
    ["can edit it", vi.fn(), true],
    ["can't", undefined, false],
  ])("says where the spread is set to a reader who %s", (_who, edit, says) => {
    render(
      <InflationRiskRow
        draftInflationStdDev=""
        editingInflation={false}
        inputs={baseInputs()}
        onInflationRiskChange={edit}
        setDraftInflationStdDev={vi.fn()}
        setEditingInflation={vi.fn()}
      />,
    );
    const tip = screen.getByTitle(/Set the rates themselves on Profiles/);
    expect(/Here you set only the spread/.test(tip.title)).toBe(says);
  });
});

describe("SimulationAssumptions — Scenario Inputs years", () => {
  it("Withdrawals Start and Projection Through count from the run's first year, not the clock's", () => {
    render(
      <SimulationAssumptions
        inputs={baseInputs()}
        numTrials={200}
        people={PEOPLE}
        firstBand={FIRST_BAND}
      />,
    );
    expect(screen.getByText("2040")).toBeInTheDocument();
    expect(screen.getByText("2070")).toBeInTheDocument();
  });

  it("each year names every person's age on hover", () => {
    render(
      <SimulationAssumptions
        inputs={baseInputs()}
        numTrials={200}
        people={PEOPLE}
        firstBand={FIRST_BAND}
      />,
    );
    expect(screen.getByTitle("2040 (Alex 65, Sam 61)")).toBeInTheDocument();
    expect(screen.getByTitle("2070 (Alex 95, Sam 91)")).toBeInTheDocument();
  });

  it("a run with no years shows both as missing", () => {
    render(
      <SimulationAssumptions
        inputs={baseInputs()}
        numTrials={200}
        people={PEOPLE}
        firstBand={undefined}
      />,
    );
    for (const label of ["Withdrawals Start", "Projection Through"])
      expect(screen.getByText(label).parentElement).toHaveTextContent(
        `${label}—`,
      );
  });
});

// 1.1 / 100 is 0.011000000000000001 and 39.3 / 100 is 0.39299999999999996.
describe("Simulation settings save a typed percent from its digits", () => {
  it("the inflation spread: 1.1% saves 0.011", () => {
    const onInflationRiskChange = vi.fn();
    render(
      <InflationRiskRow
        draftInflationStdDev="1.1"
        editingInflation
        inputs={baseInputs()}
        onInflationRiskChange={onInflationRiskChange}
        setDraftInflationStdDev={vi.fn()}
        setEditingInflation={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("OK"));
    expect(onInflationRiskChange).toHaveBeenCalledWith(0.011);
  });

  it("an asset class's return and volatility: 1.1% and 39.3% save 0.011 and 0.393", () => {
    const onChange = vi.fn();
    const { result } = renderHook(() =>
      useSimulationAssumptionDrafts(baseInputs(), onChange, undefined),
    );
    act(() => result.current.setDraftReturns({ 1: "1.1" }));
    act(() => result.current.setDraftVols({ 1: "39.3" }));
    act(() => result.current.applyEdits());
    expect(onChange).toHaveBeenCalledWith([
      { id: 1, compoundedReturn: 0.011, stdDev: 0.393 },
    ]);
  });
});

describe("where the asset class table's figures come from", () => {
  const shown = (classFigures: SimulationInputs["classFigures"]) =>
    render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({ classFigures })}
        numTrials={200}
        people={PEOPLE}
      />,
    ).container;

  it("names and links Vanguard's forecast, with its date", () => {
    const page = shown({ published: CLASS_FORECAST_SOURCE, own: [] });
    expect(
      screen.getByRole("link", {
        name: "Vanguard's forecasts of asset class performance",
      }),
    ).toHaveAttribute("href", CLASS_FORECAST_SOURCE.url);
    expect(page).toHaveTextContent("October 31, 2026.");
    expect(page).not.toHaveTextContent("Your own numbers");
  });

  it("names the household's own classes, and no source when all are", () => {
    expect(
      shown({ published: null, own: ["US Stock", "Cash"] }),
    ).toHaveTextContent("Your own numbers: US Stock, Cash.");
    expect(screen.queryByText(/Source:/)).toBeNull();
  });
});

describe("where the correlation table's values come from", () => {
  const HISTORY = /From market history, 1961 to 2026\. Sources: Methodology\./;
  const ESTIMATE = /Ledgr's older estimates: yours don't fit the new ones\./;
  const OWN = "Your own numbers: US Stock with Cash.";

  it.each<[SimulationInputs["correlationSources"], boolean, boolean, boolean]>([
    [{ history: "1961 to 2026", estimate: false, own: [] }, true, false, false],
    [
      { history: "1961 to 2026", estimate: false, own: [["US Stock", "Cash"]] },
      true,
      false,
      true,
    ],
    [
      { history: null, estimate: true, own: [["US Stock", "Cash"]] },
      false,
      true,
      true,
    ],
  ])("%j", (correlationSources, history, estimate, own) => {
    render(
      <SimulationAssumptions
        firstBand={FIRST_BAND}
        inputs={baseInputs({
          correlations: [{ classAId: 1, classBId: 2, correlation: 0.1 }],
          correlationSources,
        })}
        numTrials={200}
        people={PEOPLE}
      />,
    );
    expect(screen.queryByText(HISTORY) !== null).toBe(history);
    expect(screen.queryByText(ESTIMATE) !== null).toBe(estimate);
    expect(screen.queryByText(OWN) !== null).toBe(own);
  });
});

describe("what Apply sends of the asset class editor", () => {
  const twoClasses = () =>
    baseInputs({
      assetClasses: [
        {
          id: 1,
          name: "US Stock",
          meanReturn: 0.1,
          compoundedReturn: 0.0847,
          compoundedWithInflation: 0.1118,
          stdDev: 0.18,
        },
        {
          id: 2,
          name: "Cash",
          meanReturn: 0.0331,
          compoundedReturn: 0.033,
          compoundedWithInflation: 0.0588,
          stdDev: 0.015,
        },
      ],
    });
  // The average return an older version saved on stocks.
  const SAVED = [{ id: 1, meanReturn: 0.1 }];

  /** Opens the editor, types, applies; returns what was sent, undefined when nothing was. */
  const applied = (
    type: (d: ReturnType<typeof useSimulationAssumptionDrafts>) => void,
  ) => {
    const onChange = vi.fn<SaveAssetClassChanges>();
    const { result } = renderHook(() =>
      useSimulationAssumptionDrafts(twoClasses(), onChange, SAVED),
    );
    act(() => result.current.startEditing());
    act(() => type(result.current));
    act(() => result.current.applyEdits());
    return onChange.mock.calls[0]?.[0];
  };

  it("an untouched Apply sends nothing, so it never clears what is saved", () => {
    expect(applied(() => undefined)).toBeUndefined();
  });

  it("the same number typed another way, or cleared text, sends nothing", () => {
    expect(
      applied((d) => d.setDraftReturns((r) => ({ ...r, 2: "3.30", 1: "" }))),
    ).toBeUndefined();
  });

  it("Reset sends null, which clears every change", () => {
    const onChange = vi.fn<SaveAssetClassChanges>();
    const { result } = renderHook(() =>
      useSimulationAssumptionDrafts(twoClasses(), onChange, SAVED),
    );
    act(() => result.current.resetOverrides());
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("figures that arrive between Edit and Apply are not saved as typed", () => {
    const onChange = vi.fn<SaveAssetClassChanges>();
    const { result, rerender } = renderHook(
      ({ inputs }) => useSimulationAssumptionDrafts(inputs, onChange, []),
      { initialProps: { inputs: twoClasses() } },
    );
    act(() => result.current.startEditing());
    const { assetClasses } = twoClasses();
    rerender({
      inputs: baseInputs({
        assetClasses: assetClasses.map((c) => ({
          ...c,
          compoundedReturn: 0.05,
          stdDev: 0.1,
        })),
      }),
    });
    act(() => result.current.applyEdits());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a change to one class sends only that class", () => {
    expect(applied((d) => d.setDraftVols((v) => ({ ...v, 2: "2.0" })))).toEqual(
      [{ id: 2, stdDev: 0.02 }],
    );
  });

  it("a return typed as shown is saved when the volatility changes with it", () => {
    expect(
      applied((d) => {
        d.setDraftReturns({ 1: "8.5" });
        d.setDraftVols({ 1: "20" });
      }),
    ).toEqual([{ id: 1, compoundedReturn: 0.085, stdDev: 0.2 }]);
  });

  it("only the figure typed is sent, never the other one", () => {
    expect(
      applied((d) => d.setDraftReturns((r) => ({ ...r, 1: "6.0" }))),
    ).toEqual([{ id: 1, compoundedReturn: 0.06 }]);
    expect(
      applied((d) => d.setDraftVols((v) => ({ ...v, 1: "17.0" }))),
    ).toEqual([{ id: 1, stdDev: 0.17 }]);
  });
});
