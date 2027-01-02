"use client";

/** Dense year-over-year comparison table matching the spreadsheet layout.
 *  Row definitions are data-driven — performance categories are derived from data keys,
 *  not hardcoded arrays (per RULES.md § Code standards 4). */

import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { formatCurrency, formatDate, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import { gainLossTextColor } from "@/lib/utils/colors";
import { enteredCash, netWorthLocation } from "@/lib/pure/net-worth/net-worth";
import { netWorthChangeBetween } from "@/lib/pure/net-worth/year-end-change";
import {
  CASH_BASIS_HELP,
  combineCashBasisGainLoss,
  performanceCategoryLabel,
} from "@/lib/config/display-labels";
import { categoryHasDistributions } from "@/lib/config/account-types";
import { PERFORMANCE_STALE_DAYS } from "@/lib/constants";
import { HelpTip } from "@/components/ui/help-tip";
import type { DetailedHistoryRow } from "./types";

/** How a row's comparison should be handled for current-year data. */
type FlowType =
  | "balance" // point-in-time value — no proration
  | "contribution" // scheduled flow — prorate in Projected mode
  | "market"; // market-driven flow (gains/losses/distributions) — never prorate

type RowConfig = {
  label: string;
  accessor: (row: DetailedHistoryRow) => number | null;
  flowType: FlowType;
  /** Its change is the shared year-end one. */
  isNetWorth?: boolean;
  /** Cash-basis figure (gainLoss + discount-only employer money, e.g. ESPP),
   *  computed per account server-side (employerMatchDiscount), since a
   *  category can mix discount- and match-type employer money. */
  cashBasisAccessor?: (row: DetailedHistoryRow) => number | null;
};

/** Check if performance data is stale (>14 days since last update). */
function isPerformanceOutdated(row: DetailedHistoryRow): boolean {
  if (!row.perfLastUpdated) return true;
  const daysSince =
    (Date.now() - new Date(row.perfLastUpdated).getTime()) / 86_400_000;
  return daysSince > PERFORMANCE_STALE_DAYS;
}

/** The share of its pay the year in progress has had, to scale a whole year beside it. 0 before its
 *  first check. Null when nothing is scaled: a whole year, two alike, or no pay to time it by. */
const partYearShare = (row: DetailedHistoryRow, other: DetailedHistoryRow) =>
  row.isCurrent && !other.isCurrent && row.ytdRatio !== null && row.ytdRatio < 1
    ? row.ytdRatio
    : null;

function buildRowConfigs(
  categoryKeys: string[],
  parentCategoryKeys: string[],
  useMarketValue: boolean,
  hasOtherDebts: boolean,
): RowConfig[] {
  const house = (r: DetailedHistoryRow) =>
    useMarketValue ? r.houseValue : r.houseValueCostBasis;
  const locationOf = (r: DetailedHistoryRow) =>
    netWorthLocation({ ...r, houseValue: house(r) });
  const rows: RowConfig[] = [
    {
      label: "Gross",
      accessor: (r) => r.grossIncome,
      flowType: "balance",
    },
    {
      label: "Net Worth",
      accessor: (r) =>
        useMarketValue ? r.netWorthMarket : r.netWorthCostBasis,
      flowType: "balance",
      isNetWorth: true,
    },
    {
      label: "House",
      accessor: house,
      flowType: "balance",
    },
    // Debts as minus amounts, so paying one down reads as a gain.
    {
      label: "Mortgage",
      accessor: (r) => 0 - r.mortgageBalance,
      flowType: "balance",
    },
    {
      label: "Home equity",
      accessor: (r) => locationOf(r).homeEquity,
      flowType: "balance",
    },
  ];
  if (hasOtherDebts) {
    rows.push({
      label: "Other debts",
      accessor: (r) => locationOf(r).otherDebts,
      flowType: "balance",
    });
  }

  // Add performance category rows — derived from data keys, not hardcoded
  for (const category of categoryKeys) {
    const name = performanceCategoryLabel(category);
    rows.push({
      label: `${name} Value`,
      accessor: (r) => r.performanceByCategory[category]?.endingBalance ?? null,
      flowType: "balance",
    });
    rows.push({
      label: `${name} - Contributions`,
      accessor: (r) => r.performanceByCategory[category]?.contributions ?? null,
      flowType: "contribution",
    });
    rows.push({
      label: `${name} - Gains/Losses`,
      accessor: (r) => r.performanceByCategory[category]?.gainLoss ?? null,
      flowType: "market",
      cashBasisAccessor: (r) => {
        const cat = r.performanceByCategory[category];
        if (!cat || !cat.employerMatchDiscount) return null;
        return combineCashBasisGainLoss(
          cat.gainLoss,
          cat.employerMatchDiscount,
        );
      },
    });
    // Add distributions row for categories that have them (e.g., HSA)
    if (categoryHasDistributions(category)) {
      rows.push({
        label: `${name} - Distributions`,
        accessor: (r) =>
          r.performanceByCategory[category]?.distributions ?? null,
        flowType: "market",
      });
    }
  }

  rows.push({
    label: "Cash",
    accessor: enteredCash,
    flowType: "balance",
  });

  // Parent category rollup rows — data-driven from parentCategory
  for (const parentCat of parentCategoryKeys) {
    rows.push({
      label: `${parentCat} Value`,
      accessor: (r) =>
        r.performanceByParentCategory[parentCat]?.endingBalance ?? null,
      flowType: "balance",
    });
    rows.push({
      label: `${parentCat} - Contributions`,
      accessor: (r) =>
        r.performanceByParentCategory[parentCat]?.contributions ?? null,
      flowType: "contribution",
    });
    rows.push({
      label: `${parentCat} - Gains/Losses`,
      accessor: (r) =>
        r.performanceByParentCategory[parentCat]?.gainLoss ?? null,
      flowType: "market",
    });
  }

  // Portfolio total (all accounts combined)
  rows.push(
    {
      label: "Investment Value",
      accessor: (r) => r.portfolioTotal,
      flowType: "balance",
    },
    {
      label: "Investments - Contributions",
      accessor: (r) => r.perfContributions,
      flowType: "contribution",
    },
    {
      label: "Investments - Gains/Losses",
      accessor: (r) => r.perfGainLoss,
      flowType: "market",
    },
  );

  return rows;
}

type SpreadsheetYearOverYearTableProps = {
  yearA: DetailedHistoryRow;
  yearB: DetailedHistoryRow;
  /** When true, prorate contribution comparisons for current year (Projected Year mode). */
  annualize: boolean;
  /** When true, use market value for house/net worth; when false, use cost basis. */
  useMarketValue: boolean;
  /** When true, show stale values instead of "Outdated" label. */
  showOutdated: boolean;
};

export function SpreadsheetYearOverYearTable({
  yearA,
  yearB,
  annualize,
  useMarketValue,
  showOutdated,
}: SpreadsheetYearOverYearTableProps) {
  // Derive category keys from both years' data (union of all categories present)
  const categoryKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const key of Object.keys(yearA.performanceByCategory)) keys.add(key);
    for (const key of Object.keys(yearB.performanceByCategory)) keys.add(key);
    keys.delete("Portfolio");
    // Sort for stable order: 401k/IRA first, then HSA, then Brokerage (alphabetical works)
    return Array.from(keys).sort();
  }, [yearA, yearB]);

  // Derive parent category keys — exclude "Portfolio" (shown as the total row)
  const parentCategoryKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const key of Object.keys(yearA.performanceByParentCategory))
      keys.add(key);
    for (const key of Object.keys(yearB.performanceByParentCategory))
      keys.add(key);
    keys.delete("Portfolio");
    return Array.from(keys).sort();
  }, [yearA, yearB]);

  const hasOtherDebts =
    yearA.otherLiabilities !== 0 || yearB.otherLiabilities !== 0;

  const rowConfigs = useMemo(
    () =>
      buildRowConfigs(
        categoryKeys,
        parentCategoryKeys,
        useMarketValue,
        hasOtherDebts,
      ),
    [categoryKeys, parentCategoryKeys, useMarketValue, hasOtherDebts],
  );

  const yearAOutdated = isPerformanceOutdated(yearA);
  const yearBOutdated = isPerformanceOutdated(yearB);
  const hasProrated = annualize && (yearA.isCurrent || yearB.isCurrent);

  // One side partial, the other a full year: needs a signal apart from "*".
  const shareA = partYearShare(yearA, yearB);
  const shareB = partYearShare(yearB, yearA);
  const hasPartialYearMismatch = shareA !== null || shareB !== null;

  function fmtUpdated(iso: string | null): string | null {
    if (!iso) return null;
    return formatDate(iso, "monthDay");
  }

  return (
    <Card title="Net Worth Year over Year" className="mb-4">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b">
              <th className="text-muted py-1.5 pr-2 text-left font-medium" />
              <th className="text-muted w-28 px-2 py-1.5 text-right font-medium">
                <div>{yearA.year}</div>
                {showOutdated && yearAOutdated && yearA.isCurrent && (
                  <div className="text-caption font-normal text-amber-500">
                    as of {fmtUpdated(yearA.perfLastUpdated) ?? "never synced"}
                  </div>
                )}
              </th>
              <th className="text-muted w-28 px-2 py-1.5 text-right font-medium">
                <div>{yearB.year}</div>
                {showOutdated && yearBOutdated && yearB.isCurrent && (
                  <div className="text-caption font-normal text-amber-500">
                    as of {fmtUpdated(yearB.perfLastUpdated) ?? "never synced"}
                  </div>
                )}
              </th>
              <th className="text-muted w-20 px-2 py-1.5 text-right font-medium">
                % Chg
              </th>
              <th className="text-muted w-24 py-1.5 pl-2 text-right font-medium">
                $ Chg
              </th>
            </tr>
          </thead>
          <tbody>
            {rowConfigs.map((config, index) => {
              const valueA = config.accessor(yearA);
              const valueB = config.accessor(yearB);

              const isFlow =
                config.flowType === "contribution" ||
                config.flowType === "market";

              // "Outdated" on value cells when performance data is stale (>14 days)
              const isStaleA = isFlow && yearA.isCurrent && yearAOutdated;
              const isStaleB = isFlow && yearB.isCurrent && yearBOutdated;
              const showOutdatedA = isStaleA && !showOutdated;
              const showOutdatedB = isStaleB && !showOutdated;

              // "In Progress" on change columns only when either value is outdated
              const showInProgress = showOutdatedA || showOutdatedB;

              // Compute comparison — only prorate contributions, never gains/losses
              let dollarChange: number | null = null;
              let percentChange: number | null = null;
              let isProrated = false;

              if (valueA !== null && valueB !== null) {
                if (
                  annualize &&
                  config.flowType === "contribution" &&
                  shareA !== null
                ) {
                  const proratedB = valueB * shareA;
                  dollarChange = valueA - proratedB;
                  percentChange = safeDivide(
                    dollarChange,
                    Math.abs(proratedB),
                    null,
                  );
                  isProrated = true;
                } else if (
                  annualize &&
                  config.flowType === "contribution" &&
                  shareB !== null
                ) {
                  const proratedA = valueA * shareB;
                  dollarChange = proratedA - valueB;
                  percentChange = safeDivide(
                    dollarChange,
                    Math.abs(valueB),
                    null,
                  );
                  isProrated = true;
                } else if (config.isNetWorth) {
                  ({ change: dollarChange, changePercent: percentChange } =
                    netWorthChangeBetween(valueB, valueA));
                } else {
                  // Both finalized, both current, market flows, or Actual YTD mode
                  dollarChange = valueA - valueB;
                  percentChange = safeDivide(
                    dollarChange,
                    Math.abs(valueB),
                    null,
                  );
                }
              }

              // Market flows are never prorated: flag a partial year, so the
              // change columns aren't misread as like-for-like.
              const isUnproratedMarket =
                config.flowType === "market" && hasPartialYearMismatch;

              // Cash-basis figure: only where employer money is a purchase discount.
              const cashBasisA = config.cashBasisAccessor?.(yearA) ?? null;
              const cashBasisB = config.cashBasisAccessor?.(yearB) ?? null;

              return (
                <tr
                  key={config.label}
                  className={`border-subtle border-b ${index % 2 === 0 ? "bg-surface-sunken/50" : ""}`}
                >
                  <td className="text-secondary py-1.5 pr-2 font-medium">
                    {config.label}
                    {(yearA.isCurrent || yearB.isCurrent) && (
                      <span className="text-faint font-normal"> - YTD</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">
                    {showOutdatedA ? (
                      <span className="text-caption text-amber-500">
                        Outdated
                      </span>
                    ) : valueA !== null ? (
                      <>
                        <span
                          className={
                            isStaleA
                              ? "text-amber-500"
                              : valueA < 0
                                ? "text-red-600"
                                : "text-primary"
                          }
                        >
                          {formatCurrency(valueA)}
                        </span>
                        {cashBasisA !== null && (
                          <HelpTip
                            text={`${formatCurrency(cashBasisA)} ${CASH_BASIS_HELP}`}
                          />
                        )}
                      </>
                    ) : (
                      <span className="text-faint">&mdash;</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right whitespace-nowrap">
                    {showOutdatedB ? (
                      <span className="text-caption text-amber-500">
                        Outdated
                      </span>
                    ) : valueB !== null ? (
                      <>
                        <span
                          className={
                            isStaleB
                              ? "text-amber-500"
                              : valueB < 0
                                ? "text-red-600"
                                : "text-primary"
                          }
                        >
                          {formatCurrency(valueB)}
                        </span>
                        {cashBasisB !== null && (
                          <HelpTip
                            text={`${formatCurrency(cashBasisB)} ${CASH_BASIS_HELP}`}
                          />
                        )}
                      </>
                    ) : (
                      <span className="text-faint">&mdash;</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {showInProgress ? (
                      <span className="text-caption text-blue-500">
                        In Progress
                      </span>
                    ) : percentChange !== null ? (
                      <span
                        className={gainLossTextColor(percentChange, "good")}
                      >
                        {formatPercent(percentChange, 1)}
                        {isProrated && "*"}
                        {isUnproratedMarket && "†"}
                      </span>
                    ) : (
                      <span className="text-faint">&mdash;</span>
                    )}
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    {showInProgress ? (
                      <span className="text-caption text-blue-500">
                        In Progress
                      </span>
                    ) : dollarChange !== null ? (
                      <span className={gainLossTextColor(dollarChange, "good")}>
                        {dollarChange >= 0 ? "+" : ""}
                        {formatCurrency(dollarChange)}
                        {isProrated && "*"}
                        {isUnproratedMarket && "†"}
                      </span>
                    ) : (
                      <span className="text-faint">&mdash;</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {hasProrated && (
          <p className="text-caption text-faint mt-2">
            * Prorated — comparison year scaled to match YTD period for
            contributions
          </p>
        )}
        {hasPartialYearMismatch && (
          <p className="text-caption text-faint mt-1">
            † Not prorated — compares a partial year to a full year as-is.
            Gains/losses and distributions track actual market activity, not a
            payroll schedule, so they aren&apos;t scaled like contributions. A
            lower $/% change here can simply mean the year isn&apos;t over yet,
            not that performance is worse.
          </p>
        )}
      </div>
    </Card>
  );
}
