"use client";

import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { TABLE_FIXED_CARD } from "@/components/ui/table-frame";
import { NET_WORTH_TIPS } from "@/lib/config/display-labels/net-worth";
import {
  currencyOrDash,
  formatCurrency,
  formatPercent,
} from "@/lib/utils/format";
import { enteredCash } from "@/lib/pure/net-worth/net-worth";
import { gainLossTextColor } from "@/lib/utils/colors";
import { withNetWorthChanges } from "@/lib/pure/net-worth/year-end-change";
import type { HistoryRow } from "./types";

export function YoYTable({
  history,
  hasHouse,
}: {
  history: HistoryRow[];
  hasHouse: boolean;
}) {
  const sorted = withNetWorthChanges(history).sort((a, b) => b.year - a.year);

  return (
    <Card
      reading="netWorthHistory"
      title={
        <>
          Year-over-Year <HelpTip text={NET_WORTH_TIPS.yearOverYear} />
        </>
      }
      className="mb-8"
    >
      <ScrollEdges>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th
                className={`text-muted py-2 pr-4 text-left font-medium ${TABLE_FIXED_CARD}`}
              >
                Year
              </th>
              <th className="text-muted px-3 py-2 text-right font-medium">
                Net Worth
              </th>
              <th className="text-muted px-3 py-2 text-right font-medium">
                Investments
              </th>
              {hasHouse && (
                <th className="text-muted px-3 py-2 text-right font-medium">
                  House
                </th>
              )}
              <th className="text-muted px-3 py-2 text-right font-medium">
                Cash
              </th>
              <th className="text-muted px-3 py-2 text-right font-medium">
                Liabilities
              </th>
              <th className="text-muted px-3 py-2 text-right font-medium">
                $ Chg
              </th>
              <th className="text-muted py-2 pl-3 text-right font-medium">
                % Chg
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((h) => {
              const dollarChange = h.change;
              const percentChange = h.changePercent;
              return (
                <tr key={h.year} className="border-subtle border-b">
                  <td className={`py-2 pr-4 font-medium ${TABLE_FIXED_CARD}`}>
                    {h.year}
                    {h.isCurrent && (
                      <span className="ml-1 text-xs text-blue-600">*</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold">
                    {formatCurrency(h.netWorth)}
                  </td>
                  <td className="text-secondary px-3 py-2 text-right">
                    {formatCurrency(h.portfolioTotal)}
                  </td>
                  {hasHouse && (
                    <td className="text-secondary px-3 py-2 text-right">
                      {formatCurrency(h.houseValue)}
                    </td>
                  )}
                  <td className="text-secondary px-3 py-2 text-right">
                    {currencyOrDash(enteredCash(h))}
                  </td>
                  <td className="px-3 py-2 text-right text-red-600">
                    {formatCurrency(h.totalLiabilities)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right text-xs ${
                      dollarChange !== null
                        ? gainLossTextColor(dollarChange, "good")
                        : "text-faint"
                    }`}
                  >
                    {dollarChange !== null
                      ? `${dollarChange >= 0 ? "+" : ""}${formatCurrency(dollarChange)}`
                      : "\u2014"}
                  </td>
                  <td
                    className={`py-2 pl-3 text-right text-xs ${
                      percentChange !== null
                        ? gainLossTextColor(percentChange, "good")
                        : "text-faint"
                    }`}
                  >
                    {percentChange !== null
                      ? `${percentChange >= 0 ? "+" : ""}${formatPercent(percentChange, 1)}`
                      : "\u2014"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollEdges>
    </Card>
  );
}
