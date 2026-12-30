"use client";

/** Financial Health Stats table — compact two-column comparison of wealth metrics. Every figure
 *  comes from the server: the year-end rows' (buildYearEndHistory) and contributionRates. */

import { Card } from "@/components/ui/card";
import {
  formatCurrency,
  formatPercent,
  formatWealthScore,
} from "@/lib/utils/format";
import {
  FI_TARGET_LABELS,
  VS_INCOME_EARNED_LABEL,
  WEALTH_SCORE_LABEL,
  FI_TARGET_NOT_RECORDED_LABEL,
} from "@/lib/config/display-labels";
import { ESTIMATED_MARK } from "@/lib/config/display-labels/contributions";
import type { DetailedHistoryRow } from "./types";

type SpreadsheetHealthStatsProps = {
  yearA: DetailedHistoryRow;
  yearB: DetailedHistoryRow;
  /** When true, use market value scores; when false, use cost basis scores. */
  useMarketValue: boolean;
};

type RowDef = {
  label: string;
  format: (value: number) => string;
  /** Null when the year's income isn't known. */
  accessor: (row: DetailedHistoryRow, useMarketValue: boolean) => number | null;
  /** Whether the year's figure counts planned money; none for a figure that never does. */
  isEstimated?: (row: DetailedHistoryRow) => boolean;
};

const rateRow = (
  label: string,
  of: keyof DetailedHistoryRow["contributionRates"],
): RowDef => ({
  label,
  format: (v) => formatPercent(v, 1),
  accessor: (r) => r.contributionRates[of].rate,
  isEstimated: (r) => r.contributionRates[of].isEstimated,
});

const STAT_ROWS: RowDef[] = [
  {
    label: WEALTH_SCORE_LABEL,
    format: formatWealthScore,
    accessor: (r, useMarketValue) =>
      useMarketValue ? r.wealthScoreMarket : r.wealthScoreCostBasis,
  },
  {
    label: VS_INCOME_EARNED_LABEL,
    format: (v) => formatPercent(v),
    accessor: (r, useMarketValue) =>
      useMarketValue ? r.vsIncomeEarned.market : r.vsIncomeEarned.costBasis,
  },
  rateRow("Brokerage/ESPP Contribution Rate", "brokerage"),
  rateRow("Retirement Contribution Rate", "retirement"),
  rateRow("Investment Contribution Rate", "portfolio"),
];

export function SpreadsheetHealthStats({
  yearA,
  yearB,
  useMarketValue,
}: SpreadsheetHealthStatsProps) {
  const hasCurrentYear = yearA.isCurrent || yearB.isCurrent;

  return (
    <Card title="Financial Health Stats" className="mb-4">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b">
              <th className="text-muted py-1.5 pr-2 text-left font-medium" />
              <th className="text-muted w-24 px-2 py-1.5 text-right font-medium">
                {yearA.year}
              </th>
              <th className="text-muted w-24 py-1.5 pl-2 text-right font-medium">
                {yearB.year}
              </th>
            </tr>
          </thead>
          <tbody>
            {STAT_ROWS.map((row, index) => (
              <tr
                key={row.label}
                className={`border-subtle border-b ${index % 2 === 0 ? "bg-surface-sunken/50" : ""}`}
              >
                <td className="text-secondary py-1.5 pr-2 font-medium">
                  {row.label}
                  {hasCurrentYear && (
                    <span className="text-faint font-normal"> - YTD</span>
                  )}
                </td>
                <td className="px-2 py-1.5 text-right">
                  <StatCell
                    row={row}
                    year={yearA}
                    useMarketValue={useMarketValue}
                  />
                </td>
                <td className="py-1.5 pl-2 text-right">
                  <StatCell
                    row={row}
                    year={yearB}
                    useMarketValue={useMarketValue}
                  />
                </td>
              </tr>
            ))}
            {/* FI Progress row */}
            <tr
              className={`border-subtle border-b ${STAT_ROWS.length % 2 === 0 ? "bg-surface-sunken/50" : ""}`}
            >
              <td className="text-secondary py-1.5 pr-2 font-medium">
                FI Progress (Budget)
                {hasCurrentYear && (
                  <span className="text-faint font-normal"> - YTD</span>
                )}
              </td>
              <td className="px-2 py-1.5 text-right">
                <FiProgressCell row={yearA} />
              </td>
              <td className="py-1.5 pl-2 text-right">
                <FiProgressCell row={yearB} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function StatCell({
  row,
  year,
  useMarketValue,
}: {
  row: RowDef;
  year: DetailedHistoryRow;
  useMarketValue: boolean;
}) {
  const value = row.accessor(year, useMarketValue);
  if (value === null) return <div>—</div>;
  return (
    <>
      <div>{row.format(value)}</div>
      {row.isEstimated?.(year) && (
        <div className="text-caption text-faint">{ESTIMATED_MARK}</div>
      )}
    </>
  );
}

function FiProgressCell({ row }: { row: DetailedHistoryRow }) {
  if (row.fiProgress === null || row.fiTarget === null)
    return (
      <div className="text-caption text-faint">{FI_TARGET_LABELS.covered}</div>
    );
  return (
    <>
      <div>{formatPercent(row.fiProgress, 1)}</div>
      <div className="text-caption text-faint">
        {formatCurrency(row.portfolioTotal + row.cash)} /{" "}
        {formatCurrency(row.fiTarget)}
      </div>
      {row.fiTargetNotRecorded && (
        <div className="text-caption text-faint">
          {FI_TARGET_NOT_RECORDED_LABEL}
        </div>
      )}
    </>
  );
}
