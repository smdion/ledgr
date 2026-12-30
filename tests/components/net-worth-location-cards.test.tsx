/**
 * The cards that list the parts of net worth add up to it: the home less its mortgage, other debts
 * as a minus, each a share of net worth. Worked by hand on invented households.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { NetWorthLocationPie } from "@/components/net-worth/net-worth-location-pie";
import { SpreadsheetNetWorthLocation } from "@/components/net-worth/spreadsheet/spreadsheet-net-worth-location";
import { SpreadsheetYearOverYearTable } from "@/components/net-worth/spreadsheet/spreadsheet-year-over-year-table";
import type { DetailedHistoryRow } from "@/components/net-worth/spreadsheet/types";
import { gainLossTextColor } from "@/lib/utils/colors";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

// $618,000 + $680,000 + $40,000 - $456,396.14 = $881,603.86
const HOUSEHOLD = {
  portfolioTotal: 618000,
  houseValue: 680000,
  cash: 40000,
  otherAssets: 0,
  mortgageBalance: 456396.14,
  otherLiabilities: 0,
};
// $100,000 - $500 + $300,000 - $320,000 - $8,000 = $71,500
const UNDERWATER = {
  portfolioTotal: 100000,
  houseValue: 300000,
  cash: -500,
  otherAssets: 0,
  mortgageBalance: 320000,
  otherLiabilities: 8000,
};

/** A pie legend's line, by its name. */
const line = (name: string) =>
  screen.getByText(name, { selector: "span.text-muted" }).parentElement!
    .parentElement!;

describe("Net Worth Location card", () => {
  it("shows home equity, and shares of net worth", () => {
    const { container } = render(<NetWorthLocationPie {...HOUSEHOLD} />);
    expect(line("Investments")).toHaveTextContent("70%$618,000.00");
    expect(line("Home equity")).toHaveTextContent("25%$223,603.86");
    expect(line("Cash")).toHaveTextContent("5%$40,000.00");
    expect(screen.queryByText("Other debts")).toBeNull();
    expect(container.querySelector(".sr-only")).toHaveTextContent(
      "Net worth location: Investments $618,000.00; Home equity $223,603.86; Cash $40,000.00.",
    );
  });

  it("lists every minus part, so nothing is dropped", () => {
    const { container } = render(<NetWorthLocationPie {...UNDERWATER} />);
    expect(line("Investments")).toHaveTextContent("140%$100,000.00");
    expect(line("Home equity")).toHaveTextContent("-28%-$20,000.00");
    expect(line("Cash")).toHaveTextContent("-1%-$500.00");
    expect(line("Other debts")).toHaveTextContent("-11%-$8,000.00");
    expect(container.querySelector(".sr-only")).toHaveTextContent(
      "Net worth location: Investments $100,000.00; Home equity -$20,000.00; Cash -$500.00; Other debts -$8,000.00.",
    );
  });

  it("shows dollars alone when net worth is zero or less", () => {
    render(
      <NetWorthLocationPie
        portfolioTotal={1000}
        houseValue={0}
        cash={0}
        otherAssets={0}
        mortgageBalance={0}
        otherLiabilities={5000}
      />,
    );
    expect(line("Investments").textContent).toBe("Investments$1,000.00");
    expect(line("Other debts").textContent).toBe("Other debts-$5,000.00");
    expect(screen.queryByText("Home equity")).toBeNull();
  });
});

const year = (
  y: number,
  fields: Partial<DetailedHistoryRow>,
): DetailedHistoryRow =>
  ({
    year: y,
    isCurrent: false,
    perfLastUpdated: null,
    ytdRatio: null,
    grossIncome: 80000,
    cashEntered: true,
    netWorthMarket: 0,
    netWorthCostBasis: 0,
    perfContributions: null,
    perfGainLoss: null,
    performanceByCategory: {},
    performanceByParentCategory: {},
    ...HOUSEHOLD,
    houseValueCostBasis: 600000,
    ...fields,
  }) as DetailedHistoryRow;

/** A table's row as its cells' text, by its first cell. */
const cells = (label: string) =>
  screen
    .queryAllByRole("row")
    .map((r) => Array.from(r.querySelectorAll("td")))
    .find((tds) => tds[0]?.textContent === label);
const texts = (label: string) => cells(label)?.map((td) => td.textContent);

describe("Net Worth Location - YTD table", () => {
  const now = year(2026, {});
  const before = year(2025, { ...UNDERWATER, houseValueCostBasis: 300000 });

  it("takes each year's debts off, as shares of its own net worth", () => {
    render(
      <SpreadsheetNetWorthLocation yearA={now} yearB={before} useMarketValue />,
    );
    expect(texts("Home equity")).toEqual(["Home equity", "25%", "-28%"]);
    expect(texts("Investments")).toEqual(["Investments", "70%", "140%"]);
    expect(texts("Cash")).toEqual(["Cash", "5%", "-1%"]);
    expect(texts("Other debts")).toEqual(["Other debts", "0%", "-11%"]);
  });

  it("uses the cost basis when the view does", () => {
    // $618,000 + $40,000 + $600,000 - $456,396.14 = $801,603.86; equity $143,603.86
    render(
      <SpreadsheetNetWorthLocation
        yearA={now}
        yearB={before}
        useMarketValue={false}
      />,
    );
    expect(texts("Home equity")).toEqual(["Home equity", "18%", "-28%"]);
    expect(texts("Investments")).toEqual(["Investments", "77%", "140%"]);
  });

  it("shows dollars for a year with no net worth", () => {
    const owing = year(2025, {
      portfolioTotal: 1000,
      houseValue: 0,
      cash: 0,
      mortgageBalance: 0,
      otherLiabilities: 5000,
    });
    render(
      <SpreadsheetNetWorthLocation yearA={now} yearB={owing} useMarketValue />,
    );
    expect(texts("Other debts")).toEqual(["Other debts", "0%", "-$5,000.00"]);
    expect(texts("Investments")).toEqual(["Investments", "70%", "$1,000.00"]);
  });
});

describe("Net Worth Year over Year table", () => {
  const table = (a: DetailedHistoryRow, b: DetailedHistoryRow) =>
    render(
      <SpreadsheetYearOverYearTable
        yearA={a}
        yearB={b}
        annualize={false}
        useMarketValue
        showOutdated
      />,
    );

  it("lists the mortgage and home equity under the house, and paying down reads as good", () => {
    table(year(2026, {}), year(2025, { mortgageBalance: 476396.14 }));
    expect(texts("House")?.slice(1, 3)).toEqual(["$680,000.00", "$680,000.00"]);
    expect(texts("Mortgage")).toEqual([
      "Mortgage",
      "-$456,396.14",
      "-$476,396.14",
      "4.2%",
      "+$20,000.00",
    ]);
    expect(texts("Home equity")?.slice(1, 3)).toEqual([
      "$223,603.86",
      "$203,603.86",
    ]);
    const good = gainLossTextColor(1);
    expect(cells("Mortgage")![4]!.firstElementChild).toHaveClass(good);
    expect(cells("Mortgage")![3]!.firstElementChild).toHaveClass(good);
    expect(cells("Other debts")).toBeUndefined();
  });

  it("adds other debts when either year has any", () => {
    table(year(2026, {}), year(2025, { otherLiabilities: 8000 }));
    expect(texts("Other debts")).toEqual([
      "Other debts",
      "$0.00",
      "-$8,000.00",
      "100.0%",
      "+$8,000.00",
    ]);
  });
});
