import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProjectionYearTooltip } from "@/components/retirement-projection/projection-year-tooltip";
import { YEAR_WITHDRAWAL_LABEL } from "@/lib/config/display-labels/withdrawal";
import type { YearReading } from "@/lib/pure/retirement/year-reading";

const reading: YearReading = {
  year: 2040,
  ages: [
    { person: "Alex", age: 60 },
    { person: "Sam", age: 57 },
  ],
  label: "2040 (Alex 60, Sam 57)",
  retired: false,
  fixedReturnPlan: 900_000,
  simulated: {
    median: 1_000_000,
    band: { range: "p25-p75", low: 800_000, high: 1_200_000 },
    lostMoneyShare: null,
    exampleRuns: { low: 610_000, middle: 990_000, high: 1_480_000 },
  },
  rates: [],
  gap: null,
  flows: null,
};
const tooltip = (showRuns: boolean) =>
  render(
    <ProjectionYearTooltip
      reading={reading}
      showRuns={showRuns}
      reinvested={[]}
      routingNote={null}
      strategyEvent={undefined}
    />,
  );

describe("ProjectionYearTooltip", () => {
  it("heads the box with the year and every person's age", () => {
    tooltip(false);
    expect(screen.getByText("2040 (Alex 60, Sam 57)")).toBeInTheDocument();
  });

  it("keeps each row's label on one line, and lets a range wrap at its dash", () => {
    tooltip(false);
    expect(screen.getByText("Middle half of runs")).toHaveClass(
      "whitespace-nowrap",
    );
    const range = screen.getByText("$800,000.00 – $1,200,000.00");
    expect(range).toHaveClass("text-right");
    expect(range).not.toHaveClass("whitespace-nowrap");
  });
});

describe("ProjectionYearTooltip withdrawal line", () => {
  it("names the year's draw from retirement accounts as the withdrawal reading does", () => {
    render(
      <ProjectionYearTooltip
        reading={{
          ...reading,
          flows: {
            withdrawal: 40_000,
            socialSecurity: 0,
            socialSecurityStarts: false,
            rmd: 0,
            rmdStarts: false,
            qcd: 0,
            rmdShortfall: 0,
            unmetNeed: null,
            strategyAction: null,
          },
        }}
        showRuns={false}
        reinvested={[]}
        routingNote={null}
        strategyEvent={undefined}
      />,
    );
    expect(screen.getByText(YEAR_WITHDRAWAL_LABEL)).toBeInTheDocument();
    expect(screen.queryByText("Portfolio withdrawal")).not.toBeInTheDocument();
  });

  it("names an unmet need counted before tax", () => {
    render(
      <ProjectionYearTooltip
        reading={{
          ...reading,
          flows: {
            withdrawal: 30_000,
            socialSecurity: 0,
            socialSecurityStarts: false,
            rmd: 0,
            rmdStarts: false,
            qcd: 0,
            rmdShortfall: 0,
            unmetNeed: {
              amount: 12_000,
              basis: "before_tax",
              nonRetirement: null,
              penaltyAvoided: null,
            },
            strategyAction: null,
          },
        }}
        showRuns={false}
        reinvested={[]}
        routingNote={null}
        strategyEvent={undefined}
      />,
    );
    expect(screen.getByText("⚠ Unmet need (before tax)")).toBeInTheDocument();
  });
});

describe("ProjectionYearTooltip example runs", () => {
  it("with the switch on, the year box adds the three runs' balances", () => {
    tooltip(true);
    expect(
      screen.getByText("Example run: near the bottom tenth"),
    ).toBeInTheDocument();
    expect(screen.getByText("$610,000.00")).toBeInTheDocument();
    expect(screen.getByText("$990,000.00")).toBeInTheDocument();
    expect(screen.getByText("$1,480,000.00")).toBeInTheDocument();
  });

  it("with the switch off, it leaves them out", () => {
    tooltip(false);
    expect(
      screen.queryByText("Example run: ends in the middle"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("$990,000.00")).not.toBeInTheDocument();
  });
});
