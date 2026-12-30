import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SimulationBar } from "@/components/retirement-projection/simulation/mc-simulation-bar";
import { RETURNS_PICK_LABELS } from "@/lib/config/display-labels/growth-picks";

// The Simulation bar's top line names the mix and the profile's Returns pick, or what the run
// is centred on while it doesn't take that pick (returnsOf); a row of named figures follows.

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => ({ name: "Alex", role: "admin", permissions: [] }),
}));

const inputs = (returns: {
  source: "history" | "forecast";
  unusedBecause: "moneyGuy" | "typedRates" | null;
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

describe("the Simulation bar's figures", () => {
  it("names each figure above it and notes it below, in the bar's order", () => {
    renderBar(
      { source: "history", unusedBecause: null },
      { year: 2086, label: "2086 (Alex 90, Sam 86)" },
    );
    const rows: [string, string, string][] = [
      ["Growth today", "7.50%", "inflation included"],
      ["Growth to 2086", "6.12%", "inflation included"],
      ["Swings", "15.00%", "typical 8–19%"],
      ["Inflation", "2.50%", "typical 2–3%"],
    ];
    let previous: HTMLElement | null = null;
    for (const row of rows) {
      const figure = screen.getByText(row[0]).parentElement!;
      expect(figure.textContent).toBe(row.join(""));
      if (previous)
        expect(
          previous.compareDocumentPosition(figure) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      previous = figure;
    }
  });
});

describe("the Simulation bar's top line", () => {
  it.each(["history", "forecast"] as const)(
    "names the mix, the %s pick and the trials",
    (source) => {
      renderBar({ source, unusedBecause: null });
      expect(screen.getByText("Fewer stocks mix")).toBeInTheDocument();
      expect(
        screen.getByText(
          `${RETURNS_PICK_LABELS.returns}: ${RETURNS_PICK_LABELS.sources[source]}`,
        ),
      ).toBeInTheDocument();
      expect(screen.getByText("1,000 trials")).toBeInTheDocument();
    },
  );

  it.each([
    ["moneyGuy", "Centred on Money Guy's rates"],
    ["typedRates", "Centred on your rates by age"],
  ] as const)(
    "names what the run grows at while it doesn't take the pick (%s)",
    (unusedBecause, centredOn) => {
      renderBar({ source: "history", unusedBecause });
      expect(
        screen.queryByText(new RegExp(`^${RETURNS_PICK_LABELS.returns}:`)),
      ).toBeNull();
      expect(screen.getByText(centredOn)).toBeInTheDocument();
    },
  );
});
