/**
 * Simulation Outcome Distribution: the title names the page's dollar basis,
 * and the withdrawal range says it is always today's dollars.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OutcomeDistributionPanel } from "@/components/retirement-projection/simulation/mc-outcome-distribution";

function show(dollarMode: "nominal" | "real") {
  render(
    <TooltipProvider>
      <OutcomeDistributionPanel
        outcomeDistribution={{
          dollarMode,
          medianEndBalance: 900000,
          p5EndBalance: 100000,
          terminalBalance: {
            p10: 200000,
            p25: 500000,
            median: 900000,
            p75: 1200000,
            p90: 1500000,
          },
          sustainableWithdrawalPV: { p25: 40000, p75: 60000 },
          computeTimeMs: 1200,
        }}
      />
    </TooltipProvider>,
  );
}

describe("OutcomeDistributionPanel dollar basis", () => {
  it("names today's dollars under the real switch", () => {
    show("real");
    expect(screen.getByText("Outcome Distribution (today's $)")).toBeTruthy();
  });

  it("names nominal dollars under the nominal switch", () => {
    show("nominal");
    expect(screen.getByText("Outcome Distribution (nominal $)")).toBeTruthy();
  });

  it("keeps the withdrawal range in today's dollars on either switch", () => {
    show("nominal");
    expect(
      screen.getByText(
        "First retirement year's withdrawal (middle half of runs, today's $)",
      ),
    ).toBeTruthy();
  });
});
