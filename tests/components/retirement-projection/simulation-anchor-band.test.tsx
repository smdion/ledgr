/**
 * The Simulation bar's rate figure: under Guardrails it is the Anchor rate, with the band its
 * saved rails put around it and what each rail does; any other strategy keeps the First-year rate.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SimulationRunTiles } from "@/components/retirement-projection/simulation/mc-summary-tiles";
import {
  FIRST_YEAR_RATE_LABEL,
  FIRST_YEAR_RATE_TIP,
} from "@/lib/config/display-labels/withdrawal";
import { SIMULATION_BAR_LABELS } from "@/lib/config/display-labels/simulation";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text?: string }) => (
    <span data-testid="help-tip" title={text} />
  ),
}));

/** The rate figure: its name, number and note, and its tip. */
function rateFigure(name: string) {
  const figure = screen.getByText(name).parentElement!;
  const tip = figure.querySelector("[data-testid=help-tip]");
  return { text: figure.textContent, tip: tip?.getAttribute("title") };
}

const inputs = (
  withdrawalStrategy: string,
  guardrails: {
    upperGuardrail: number;
    lowerGuardrail: number;
    increasePercent: number;
    decreasePercent: number;
  } | null,
) => ({
  withdrawalStrategy,
  guardrails,
  inflationRate: 0.025,
  inflationRisk: { stdDev: 0.01 },
  spendingRaiseRate: 0.03,
  spendingRaiseSet: true,
});

function renderTiles(si: ReturnType<typeof inputs>, anchors: boolean) {
  render(
    <SimulationRunTiles
      firstDecumYear={null}
      deflate={(v: number) => v}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the tiles read
      si={si as any}
      dollarMode="real"
      rate={0.04}
      anchors={anchors}
    />,
  );
}

describe("the Simulation bar's rate figure", () => {
  it("under Guardrails shows the anchor's band and moves from the saved params", () => {
    renderTiles(
      inputs("guyton_klinger", {
        upperGuardrail: 0.75,
        lowerGuardrail: 1.25,
        increasePercent: 0.05,
        decreasePercent: 0.15,
      }),
      true,
    );
    const figure = rateFigure("Anchor rate");
    expect(figure.text).toBe(
      "Anchor rate4.00%spending ÷ balance · guardrails 3.00–5.00%",
    );
    expect(figure.tip).toBe(
      "Your first-year spending, less Social Security, as a share of your balance. Guardrails keep you near it: above 5.00% spending is cut 15% (not in the Projection's final 15 years), below 3.00% it's raised 5%.",
    );
  });

  it("under another strategy keeps the First-year rate's note and tip", () => {
    renderTiles(inputs("fixed", null), false);
    const figure = rateFigure(FIRST_YEAR_RATE_LABEL);
    expect(figure.text).toBe(
      `${FIRST_YEAR_RATE_LABEL}4.00%${SIMULATION_BAR_LABELS.balanceNote}`,
    );
    expect(figure.tip).toBe(FIRST_YEAR_RATE_TIP);
  });
});
