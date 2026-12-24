/** The Contributions page's Profile Comparison card: today's savings beside another profile's. */

import { Card } from "@/components/ui/card";
import { gainLossTextColor } from "@/lib/utils/colors";
import { formatCurrency } from "@/lib/utils/format";

export function ProfileComparisonCard({
  rows,
  inPeriod,
}: {
  rows: { label: string; current: number; profile: number }[];
  /** A year's household money in the period the page shows. */
  inPeriod: (annual: number) => number;
}) {
  const money = (annual: number) => formatCurrency(inPeriod(annual));
  return (
    <Card title="Profile Comparison" className="mb-6">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted border-b text-xs">
            <th className="py-1 text-left font-normal">Metric</th>
            <th className="py-1 text-right font-normal">Current</th>
            <th className="py-1 text-right font-normal">Profile</th>
            <th className="py-1 text-right font-normal">Delta</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const delta = row.profile - row.current;
            return (
              <tr key={row.label} className="border-subtle border-b">
                <td className="py-1.5">{row.label}</td>
                <td className="py-1.5 text-right">{money(row.current)}</td>
                <td className="py-1.5 text-right">{money(row.profile)}</td>
                <td
                  className={`py-1.5 text-right font-medium ${gainLossTextColor(delta)}`}
                >
                  {delta > 0 ? "+" : ""}
                  {money(delta)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
