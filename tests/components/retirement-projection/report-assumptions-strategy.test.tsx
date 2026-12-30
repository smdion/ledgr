/**
 * The report states the active strategy's own parameters — read from each
 * field's column — and where Social Security sits.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ReportAssumptionsSummary } from "@/components/retirement-projection/report/report-assumptions-summary";
import { FI_SPENDING_VALUES } from "@/lib/config/fi-spending";
import { FI_SPENDING_BASIS, FI_TARGET_RULE } from "@/lib/config/display-labels";

describe("ReportAssumptionsSummary — growth", () => {
  const listed = (
    choice: "default" | "moneyGuy" | "typedRates",
    first: number,
    ...later: number[]
  ) => {
    render(
      <ReportAssumptionsSummary
        settings={{ fiRate: 0.04 }}
        retirementBudget={null}
        growth={{
          choice,
          first: { year: 2026, rate: first },
          later: later.map((rate, i) => ({ year: 2070 + i, rate })),
        }}
      />,
    );
    return (label: string) => screen.getByText(label).parentElement;
  };

  it("a mix: its name, and the rate it starts and ends at", () => {
    const row = listed("default", 0.0912, 0.0701, 0.0604);
    expect(row("Growth choice")).toHaveTextContent("Balanced");
    expect(row("Growth rate")).toHaveTextContent(
      "9.1% in 2026, 6.0% by 2071, inflation included",
    );
  });

  it("Money Guy: the rate it starts and ends at", () => {
    const row = listed("moneyGuy", 0.083, 0.083, 0.056);
    expect(row("Growth choice")).toHaveTextContent("Money Guy");
    expect(row("Growth rate")).toHaveTextContent(
      "8.3% in 2026, 5.6% by 2071, inflation included",
    );
  });

  it("Money Guy from 65: one rate", () => {
    const row = listed("moneyGuy", 0.056, 0.056);
    expect(row("Growth rate")).toHaveTextContent(
      "5.6% every year, inflation included",
    );
  });

  it("typed rates that end where they start don't read as one rate every year", () => {
    const row = listed("typedRates", 0.07, 0.05, 0.07);
    expect(row("Growth choice")).toHaveTextContent("Your rates by age");
    expect(row("Growth rate")).toHaveTextContent(
      "7.0% in 2026, 7.0% by 2071, inflation included",
    );
  });
});

describe("ReportAssumptionsSummary — strategy parameters", () => {
  it("Constant Percentage: its percentages, and Social Security from the switch", () => {
    render(
      <ReportAssumptionsSummary
        settings={{
          fiRate: 0.04,
          withdrawalStrategy: "constant_percentage",
          cpWithdrawalPercent: "0.045",
          cpFloorPercent: "0.9",
          cpSsInAmount: true,
        }}
        retirementBudget={60000}
      />,
    );
    expect(screen.getByText("4.5%")).toBeInTheDocument();
    expect(
      screen.getByText("comes out of the strategy's amount"),
    ).toBeInTheDocument();
  });

  it("VPW with nothing stored: Social Security on top (the published method)", () => {
    render(
      <ReportAssumptionsSummary
        settings={{
          fiRate: 0.04,
          withdrawalStrategy: "vpw",
          vpwCap: "0.1",
        }}
        retirementBudget={60000}
      />,
    );
    expect(screen.getByText("on top of the withdrawal")).toBeInTheDocument();
    expect(screen.getByText("10%")).toBeInTheDocument();
  });

  it("a stored key no strategy has reads as Fixed, the strategy it runs as", () => {
    render(
      <ReportAssumptionsSummary
        settings={{ fiRate: 0.04, withdrawalStrategy: "retired_strategy" }}
        retirementBudget={60000}
      />,
    );
    expect(screen.getByText("Fixed")).toBeInTheDocument();
    expect(screen.queryByText("retired_strategy")).not.toBeInTheDocument();
  });

  it.each([
    [60000, "$60,000.00/yr in today's dollars"],
    [null, "—"],
  ])("a Retirement budget of %s reads %s", (retirementBudget, text) => {
    render(
      <ReportAssumptionsSummary
        settings={{ fiRate: 0.04, withdrawalStrategy: "fixed" }}
        retirementBudget={retirementBudget}
      />,
    );
    expect(
      screen.getByText("Retirement budget").parentElement,
    ).toHaveTextContent(`Retirement budget${text}`);
  });

  it.each(FI_SPENDING_VALUES)(
    "under the FI rate, says what the profile's FI target covers on %s",
    (fiSpending) => {
      render(
        <ReportAssumptionsSummary
          settings={{ fiRate: 0.04, withdrawalStrategy: "fixed" }}
          retirementBudget={60000}
          fiSpending={fiSpending}
        />,
      );
      const note = screen.getByText(/no withdrawal strategy does/);
      expect(note).toHaveTextContent(
        `${FI_TARGET_RULE} ${FI_SPENDING_BASIS[fiSpending]}`,
      );
    },
  );
});
