"use client";

/** Spreadsheet-style dashboard view for the Trends page.
 *  Two-column layout: tables on left, charts on right.
 *  Reuses existing chart components — no reimplementation. */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { SpreadsheetControls } from "./spreadsheet-controls";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { useScenario } from "@/lib/context/scenario-context";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { SpreadsheetYearOverYearTable } from "./spreadsheet-year-over-year-table";
import { SpreadsheetHealthStats } from "./spreadsheet-health-stats";
import { SpreadsheetTaxLocation } from "./spreadsheet-tax-location";
import { SpreadsheetNetWorthLocation } from "./spreadsheet-net-worth-location";
import { NetWorthLineChart } from "@/components/net-worth/net-worth-line-chart";
import { JourneyToAbundanceChart } from "@/components/net-worth/journey-to-abundance-chart";
import { NetWorthPies } from "@/components/net-worth/net-worth-today-cards";
import type { HistoryRow } from "@/components/net-worth/types";

type SpreadsheetViewProps = {
  /** Chart-ready history rows (from listHistory). */
  displayHistory: HistoryRow[] | undefined;
  /** Primary person's birth year for Journey to Abundance and age calculations. */
  primaryBirthYear: number | null;
  /** Current portfolio total (for pie charts). */
  portfolioTotal: number;
  /** Display home value (market or cost basis); null with no portfolio snapshot. */
  displayHomeValue: number | null;
  /** Current cash value. */
  cash: number;
  /** Current other assets value. */
  otherAssets: number;
  /** Today's mortgage balance and other debts. */
  mortgageBalance: number;
  otherLiabilities: number;
  /** Portfolio broken down by tax type. */
  byTaxType: Map<string, number>;
  /** Market value toggle state. */
  useMarketValue: boolean;
  /** Toggle market value. */
  onToggleMarketValue: () => void;
  /** Chart X-axis mode. */
  chartXAxis: "year" | "age";
  /** Chart X-axis toggle callback. */
  onChartXAxisChange: (mode: "year" | "age") => void;
};

export function SpreadsheetView({
  displayHistory,
  primaryBirthYear,
  portfolioTotal,
  displayHomeValue,
  cash,
  otherAssets,
  mortgageBalance,
  otherLiabilities,
  byTaxType,
  useMarketValue,
  onToggleMarketValue,
  chartXAxis,
  onChartXAxisChange,
}: SpreadsheetViewProps) {
  const targeting = useYearEndTargetingInput();
  // Re-read each time it opens: this year's contribution rates count the contributions and pay set
  // up on other pages, which don't refresh this one.
  const { data: detailedData } = trpc.netWorth.computeDetailedHistory.useQuery(
    targeting,
    { staleTime: 0 },
  );

  // Available years from detailed history
  const availableYears = useMemo(
    () => detailedData?.years.map((h) => h.year) ?? [],
    [detailedData],
  );

  // Global view mode from scenario context (Projected Year vs Actual YTD)
  const { viewMode } = useScenario();

  const [showOutdated, setShowOutdated] = useState(false);

  // Year selection state — default to two most recent years
  const [yearA, setYearA] = useState<number | null>(null);
  const [yearB, setYearB] = useState<number | null>(null);

  const effectiveYearA =
    yearA ??
    (availableYears.length > 0
      ? availableYears[availableYears.length - 1]!
      : 0);
  const effectiveYearB =
    yearB ??
    (availableYears.length > 1
      ? availableYears[availableYears.length - 2]!
      : 0);

  // Find history rows for selected years
  const yearARow = useMemo(
    () => detailedData?.years.find((h) => h.year === effectiveYearA),
    [detailedData, effectiveYearA],
  );
  const yearBRow = useMemo(
    () => detailedData?.years.find((h) => h.year === effectiveYearB),
    [detailedData, effectiveYearB],
  );

  if (!detailedData || availableYears.length < 2 || !yearARow || !yearBRow) {
    return (
      <p className="text-muted py-8 text-center text-sm">
        Need at least two years of data for the spreadsheet view.
      </p>
    );
  }

  return (
    <div>
      <SpreadsheetControls
        availableYears={availableYears}
        yearA={effectiveYearA}
        yearB={effectiveYearB}
        onYearAChange={setYearA}
        onYearBChange={setYearB}
        useMarketValue={useMarketValue}
        onToggleMarketValue={onToggleMarketValue}
        showOutdated={showOutdated}
        onToggleShowOutdated={() => setShowOutdated((v) => !v)}
      />
      <ViewNote text={VIEW_NOTES.recordedYear} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left column: tables */}
        <div className="space-y-0">
          <SpreadsheetYearOverYearTable
            yearA={yearARow}
            yearB={yearBRow}
            annualize={viewMode !== "ytd"}
            useMarketValue={useMarketValue}
            showOutdated={showOutdated}
          />

          <SpreadsheetHealthStats
            yearA={yearARow}
            yearB={yearBRow}
            useMarketValue={useMarketValue}
          />

          <SpreadsheetTaxLocation
            yearA={yearARow.portfolioByTaxLocation}
            yearB={yearBRow.portfolioByTaxLocation}
            yearALabel={yearARow.year}
            yearBLabel={yearBRow.year}
          />

          <SpreadsheetNetWorthLocation
            yearA={yearARow}
            yearB={yearBRow}
            useMarketValue={useMarketValue}
          />
        </div>

        {/* Right column: charts (reusing existing components) */}
        <div className="space-y-4">
          {/* Chart X-axis toggle */}
          <div className="flex justify-end">
            <div className="flex items-center gap-1 text-xs">
              <span className="text-muted">X-Axis:</span>
              <button
                onClick={() => onChartXAxisChange("year")}
                className={`rounded-full px-2 py-0.5 transition-colors ${chartXAxis === "year" ? "bg-blue-600 text-white" : "bg-surface-elevated text-muted hover:bg-surface-strong"}`}
              >
                Year
              </button>
              <button
                onClick={() => onChartXAxisChange("age")}
                className={`rounded-full px-2 py-0.5 transition-colors ${chartXAxis === "age" ? "bg-blue-600 text-white" : "bg-surface-elevated text-muted hover:bg-surface-strong"}`}
              >
                Age
              </button>
            </div>
          </div>

          {displayHistory && displayHistory.length > 1 && (
            <NetWorthLineChart
              history={displayHistory}
              xAxisMode={chartXAxis}
              primaryBirthYear={primaryBirthYear}
            />
          )}

          {displayHistory && displayHistory.length > 1 && primaryBirthYear && (
            <JourneyToAbundanceChart
              history={displayHistory}
              primaryBirthYear={primaryBirthYear}
              xAxisMode={chartXAxis}
            />
          )}

          <NetWorthPies
            portfolioTotal={portfolioTotal}
            houseValue={displayHomeValue}
            cash={cash}
            otherAssets={otherAssets}
            mortgageBalance={mortgageBalance}
            otherLiabilities={otherLiabilities}
            byTaxType={byTaxType}
            className="grid grid-cols-1 gap-4"
          />
        </div>
      </div>
    </div>
  );
}
