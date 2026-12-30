/**
 * A year whose gross income isn't known, on screen: a dash with the year it
 * needs, never $0 or 0%, and an admin can blank a saved one.
 */
import { describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render as renderBare,
  screen,
  within,
} from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditableCell } from "@/components/historical/cells";
import { MetricsRow } from "@/components/net-worth/metrics-row";
import { SpreadsheetHealthStats } from "@/components/net-worth/spreadsheet/spreadsheet-health-stats";
import type { DetailedHistoryRow } from "@/components/net-worth/spreadsheet/types";
import { ESTIMATED_MARK } from "@/lib/config/display-labels/contributions";
import { contributionRates } from "@/lib/pure/net-worth/contribution-rate";

const render = (ui: React.ReactElement) =>
  renderBare(ui, { wrapper: TooltipProvider });

const money = {
  fiProgress: 0.2,
  fiTarget: 1_000_000,
  netWorthMarket: 200_000,
  netWorthCostBasis: 200_000,
};

describe("Net Worth's score card", () => {
  it("shows a dash and names the years the score needs", () => {
    render(
      <MetricsRow
        {...money}
        wealthScore={null}
        scoreIncomeNeeded={[2024, 2026]}
        vsIncomeEarned={{ share: null, years: 6, needed: [2019, 2024, 2026] }}
      />,
    );
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(
      screen.getByText(
        "Wealth Score needs gross income for 2024 and 2026. An admin can add it on Historical.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Net worth vs. income earned needs gross income for 2019, 2024 and 2026. An admin can add it on Historical.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Accumulator|on record/)).toBeNull();
  });

  it("shows both scores, the band and the years when every year is known", () => {
    render(
      <MetricsRow
        {...money}
        wealthScore={1.0079}
        scoreIncomeNeeded={undefined}
        vsIncomeEarned={{ share: 510 / 330, years: 3, needed: [] }}
      />,
    );
    expect(screen.getByText("1.01×")).toBeInTheDocument();
    expect(screen.getByText("AAW — Average Accumulator")).toBeInTheDocument();
    expect(screen.getByText("155%")).toBeInTheDocument();
    expect(
      screen.getByText("Over 3 years of income on record"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/needs gross income/)).toBeNull();
  });
});

describe("the spreadsheet's Financial Health Stats", () => {
  /** A finished year's rates on this pay, with $8,000 put in. */
  const rates = (paySoFar: number | null) =>
    contributionRates(
      {
        isCurrent: false,
        paySoFar,
        perfContributions: 8_000,
        performanceByCategory: {},
      },
      [],
    );
  const year = (
    y: number,
    fields: Partial<DetailedHistoryRow>,
  ): DetailedHistoryRow => ({
    ...money,
    year: y,
    netWorth: 200_000,
    houseValueCostBasis: 0,
    portfolioTotal: 190_000,
    portfolioByType: {},
    cash: 10_000,
    cashEntered: true,
    houseValue: 0,
    mortgageBalance: 0,
    otherAssets: 0,
    otherLiabilities: 0,
    grossIncome: 80_000,
    contributionRates: rates(80_000),
    combinedAgi: null,
    isCurrent: false,
    perfLastUpdated: null,
    perfContributions: 8_000,
    perfGainLoss: null,
    performanceByCategory: {},
    performanceByParentCategory: {},
    portfolioByTaxLocation: { retirement: {}, portfolio: {} },
    ytdRatio: 1,
    wealthScoreMarket: 0.5,
    wealthScoreCostBasis: 0.5,
    vsIncomeEarned: { market: 2.5, costBasis: 2.4, years: 1, needed: [] },
    fiTargetNotRecorded: false,
    averageAge: 40,
    effectiveIncome: 80_000,
    ...fields,
  });

  it("dashes the score and the three contribution rates of the unknown year alone", () => {
    render(
      <SpreadsheetHealthStats
        yearA={year(2026, {
          grossIncome: null,
          contributionRates: rates(null),
          effectiveIncome: null,
          wealthScoreMarket: null,
        })}
        yearB={year(2025, {})}
        useMarketValue
      />,
    );
    const cells = (label: string) =>
      within(screen.getByText(label).closest("tr")!)
        .getAllByRole("cell")
        .slice(1)
        .map((c) => c.textContent);
    expect(cells("Wealth Score")).toEqual(["—", "0.50×"]);
    expect(cells("Net worth vs. income earned")).toEqual(["250%", "250%"]);
    expect(cells("Investment Contribution Rate")).toEqual(["—", "10.0%"]);
    expect(cells("Retirement Contribution Rate")).toEqual(["—", "0.0%"]);
    expect(cells("Brokerage/ESPP Contribution Rate")).toEqual(["—", "0.0%"]);
  });

  it("marks this year's rate that counts planned money, however old the last update", () => {
    render(
      <SpreadsheetHealthStats
        yearA={year(2026, {
          isCurrent: true,
          perfLastUpdated: "2026-01-02T12:00:00.000Z",
          contributionRates: {
            retirement: { rate: 0.12, isEstimated: true },
            brokerage: { rate: 0, isEstimated: false },
            portfolio: { rate: 0.1436, isEstimated: true },
          },
        })}
        yearB={year(2025, {})}
        useMarketValue
      />,
    );
    expect(screen.getByText("14.4%")).toBeInTheDocument();
    expect(screen.getAllByText(ESTIMATED_MARK)).toHaveLength(2);
  });
});

describe("Historical's gross income cell", () => {
  const edit = (props: { value: number | null; onClear?: () => void }) => {
    const onSave = vi.fn();
    render(
      <EditableCell
        field="grossIncome"
        year={2025}
        isCurrent={false}
        isSaving={false}
        notes={{}}
        onUpsertNote={vi.fn()}
        onSave={onSave}
        {...props}
      />,
    );
    fireEvent.doubleClick(screen.getByText(props.value === null ? "—" : /\$/));
    return { onSave, input: screen.getByRole("spinbutton") };
  };
  const blank = (input: HTMLElement) => {
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
  };

  it("blanked, it clears the saved figure once", () => {
    const onClear = vi.fn();
    const { input, onSave } = edit({ value: 90_000, onClear });
    blank(input);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("$0 typed is saved as $0, not cleared", () => {
    const onClear = vi.fn();
    const { input, onSave } = edit({ value: null, onClear });
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);
    expect(onSave).toHaveBeenCalledWith(2025, { grossIncome: 0 });
    expect(onClear).not.toHaveBeenCalled();
  });

  it("text that isn't a number clears nothing", () => {
    const onClear = vi.fn();
    const { input } = edit({ value: 90_000, onClear });
    Object.defineProperty(input, "validity", { value: { badInput: true } });
    blank(input);
    expect(onClear).not.toHaveBeenCalled();
  });

  it("a cell that can't be cleared keeps its figure when blanked", () => {
    const { input, onSave } = edit({ value: 90_000 });
    blank(input);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("$90,000.00")).toBeInTheDocument();
  });
});
