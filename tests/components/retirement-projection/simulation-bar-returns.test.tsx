import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SimulationBar } from "@/components/retirement-projection/simulation/mc-simulation-bar";
import { RETURNS_PICK_LABELS } from "@/lib/config/display-labels/simulation";

// The Simulation bar names the profile's Returns pick beside its Mix, and nothing while the
// run doesn't take that pick (the settings row's rule, returnsOf).

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

const inputs = (returns: {
  source: "history" | "forecast";
  unusedBecause: "ownRates" | "centred" | null;
}) => ({
  withdrawalStrategy: "fixed_real",
  preset: "default",
  presetLabel: "Fewer stocks",
  presetDescription: "Fewer stocks.",
  returns,
  taxMode: "simple",
  hasAssetClassOverrides: false,
  assetClasses: [{ id: 1, name: "US Stock", meanReturn: 0.08, stdDev: 0.15 }],
  currentAllocation: { 1: 1 },
  lifetimeMedianRate: 0.0612,
  blendedMedianRate: 0.075,
  blendedReturn: 0.08,
  blendedVol: 0.15,
  inflationRate: 0.025,
  inflationRisk: { stdDev: 0.01 },
  spendingRaiseRate: 0.03,
  spendingRaiseSet: true,
  computedAt: null,
});

function renderBar(
  returns: Parameters<typeof inputs>[0],
  lastYear?: { year: number; label: string },
) {
  render(
    <SimulationBar
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the bar reads
      si={inputs(returns) as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the bar reads
      mcr={{ numTrials: 1000 } as any}
      result={null}
      deflate={(v: number) => v}
      dollarMode="real"
      handleRerun={vi.fn()}
      isRerunning={false}
      handleClearCache={vi.fn()}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the bar reads
      clearProjectionCacheMutation={{ isPending: false } as any}
      setShowAssumptions={vi.fn()}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the bar reads
      lastYear={lastYear as any}
    />,
  );
}

describe("the Simulation bar's growth tiles", () => {
  it("shows today's rate and the plan's compounded rate to its last year", () => {
    renderBar(
      { source: "history", unusedBecause: null },
      { year: 2086, label: "2086 (Alex 90, Sam 86)" },
    );
    expect(screen.getByText("7.50%")).toBeInTheDocument();
    expect(screen.getByText("compound growth today")).toBeInTheDocument();
    expect(screen.getByText("6.12%")).toBeInTheDocument();
    expect(
      screen.getByText("compound growth, now to 2086"),
    ).toBeInTheDocument();
  });
});

describe("the Simulation bar's Returns pick", () => {
  it.each(["history", "forecast"] as const)(
    "names the %s pick beside the Mix",
    (source) => {
      renderBar({ source, unusedBecause: null });
      expect(screen.getByText("Fewer stocks")).toBeInTheDocument();
      expect(
        screen.getByText(
          `${RETURNS_PICK_LABELS.returns}: ${RETURNS_PICK_LABELS.sources[source]}`,
        ),
      ).toBeInTheDocument();
    },
  );

  it.each(["ownRates", "centred"] as const)(
    "names nothing while the run doesn't take it (%s)",
    (unusedBecause) => {
      renderBar({ source: "history", unusedBecause });
      expect(
        screen.queryByText(new RegExp(`^${RETURNS_PICK_LABELS.returns}:`)),
      ).toBeNull();
    },
  );
});
