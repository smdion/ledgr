/**
 * The Net Worth spreadsheet's FI Progress cell says when a finalized year's
 * FI target is today's, because none was recorded when it was finalized.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SpreadsheetHealthStats } from "@/components/net-worth/spreadsheet/spreadsheet-health-stats";
import type { DetailedHistoryRow } from "@/components/net-worth/spreadsheet/types";
import { FI_TARGET_NOT_RECORDED_LABEL } from "@/lib/config/display-labels";

const year = (
  y: number,
  fields: Partial<DetailedHistoryRow>,
): DetailedHistoryRow => ({
  year: y,
  netWorth: 100000,
  netWorthCostBasis: 100000,
  netWorthMarket: 100000,
  houseValueCostBasis: 0,
  portfolioTotal: 90000,
  portfolioByType: {},
  cash: 10000,
  cashEntered: true,
  houseValue: 0,
  mortgageBalance: 0,
  otherAssets: 0,
  otherLiabilities: 0,
  grossIncome: 80000,
  contributionRates: {
    retirement: { rate: 0, isEstimated: false },
    brokerage: { rate: 0, isEstimated: false },
    portfolio: { rate: 0, isEstimated: false },
  },
  combinedAgi: 80000,
  isCurrent: false,
  perfLastUpdated: null,
  perfContributions: null,
  perfGainLoss: null,
  performanceByCategory: {},
  performanceByParentCategory: {},
  portfolioByTaxLocation: { retirement: {}, portfolio: {} },
  ytdRatio: 1,
  wealthScoreMarket: 0.5,
  wealthScoreCostBasis: 0.5,
  aawScoreMarket: 1,
  aawScoreCostBasis: 1,
  fiProgress: 0.25,
  fiTarget: 400000,
  fiTargetNotRecorded: false,
  averageAge: 40,
  effectiveIncome: 80000,
  lifetimeEarnings: 800000,
  ...fields,
});

const renderPair = (yearA: DetailedHistoryRow, yearB: DetailedHistoryRow) =>
  render(
    <SpreadsheetHealthStats
      yearA={yearA}
      yearB={yearB}
      useMarketValue={true}
    />,
  );

describe("Financial Health Stats: FI Progress", () => {
  it("marks a finalized year whose target was not recorded", () => {
    renderPair(year(2022, { fiTargetNotRecorded: true }), year(2023, {}));
    expect(screen.getAllByText(FI_TARGET_NOT_RECORDED_LABEL)).toHaveLength(1);
  });

  it("adds nothing when both years recorded their target", () => {
    renderPair(year(2022, {}), year(2023, {}));
    expect(screen.queryByText(FI_TARGET_NOT_RECORDED_LABEL)).toBeNull();
  });
});
