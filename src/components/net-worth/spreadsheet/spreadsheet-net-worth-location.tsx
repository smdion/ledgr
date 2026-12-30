"use client";

/** Net Worth Location YTD — each year's parts as shares of its net worth; its dollars when net
 *  worth is zero or less. */

import { Card } from "@/components/ui/card";
import { netWorthLocation } from "@/lib/pure/net-worth/net-worth";
import { formatPercent, formatCurrency } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import type { DetailedHistoryRow } from "./types";

type SpreadsheetNetWorthLocationProps = {
  yearA: DetailedHistoryRow;
  yearB: DetailedHistoryRow;
  useMarketValue: boolean;
};

type Location = ReturnType<typeof netWorthLocation>;

const LOCATION_ROWS: { label: string; key: keyof Location }[] = [
  { label: "Home equity", key: "homeEquity" },
  { label: "Investments", key: "investments" },
  { label: "Cash", key: "cash" },
  { label: "Other Assets", key: "otherAssets" },
  { label: "Other debts", key: "otherDebts" },
];

const shown = (value: number, netWorth: number) => (
  <span className={value < 0 ? "text-red-600" : undefined}>
    {netWorth > 0
      ? formatPercent(safeDivide(value, netWorth, 0))
      : formatCurrency(value)}
  </span>
);

export function SpreadsheetNetWorthLocation({
  yearA,
  yearB,
  useMarketValue,
}: SpreadsheetNetWorthLocationProps) {
  const locationOf = (row: DetailedHistoryRow) =>
    netWorthLocation({
      ...row,
      houseValue: useMarketValue ? row.houseValue : row.houseValueCostBasis,
    });
  const atA = locationOf(yearA);
  const atB = locationOf(yearB);

  return (
    <Card title="Net Worth Location - YTD" className="mb-4">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b">
              <th className="text-muted py-1.5 pr-2 text-left font-medium" />
              <th className="text-muted w-20 px-2 py-1.5 text-right font-medium">
                {yearA.year}
              </th>
              <th className="text-muted w-20 py-1.5 pl-2 text-right font-medium">
                {yearB.year}
              </th>
            </tr>
          </thead>
          <tbody>
            {LOCATION_ROWS.map((row, index) => {
              const valA = atA[row.key];
              const valB = atB[row.key];
              // Skip rows where both years have zero
              if (valA === 0 && valB === 0) return null;

              return (
                <tr
                  key={row.label}
                  className={`border-subtle border-b ${index % 2 === 0 ? "bg-surface-sunken/50" : ""}`}
                >
                  <td className="text-secondary py-1.5 pr-2 font-medium">
                    {row.label}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {shown(valA, atA.netWorth)}
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    {shown(valB, atB.netWorth)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
