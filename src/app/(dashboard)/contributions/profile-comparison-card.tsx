/** The Contributions page's Profile Comparison card: today's savings beside another profile's. */

import { Card } from "@/components/ui/card";
import {
  TABLE_CELL,
  TABLE_HEAD_CELL,
  TABLE_ROW,
  TableFrame,
} from "@/components/ui/table-frame";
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
      <TableFrame>
        <thead>
          <tr>
            <th className={`${TABLE_HEAD_CELL} text-left`}>Metric</th>
            <th className={`${TABLE_HEAD_CELL} text-right`}>Current</th>
            <th className={`${TABLE_HEAD_CELL} text-right`}>Profile</th>
            <th className={`${TABLE_HEAD_CELL} text-right`}>Delta</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const delta = row.profile - row.current;
            return (
              <tr key={row.label} className={TABLE_ROW}>
                <td className={TABLE_CELL}>{row.label}</td>
                <td className={`${TABLE_CELL} text-right`}>
                  {money(row.current)}
                </td>
                <td className={`${TABLE_CELL} text-right`}>
                  {money(row.profile)}
                </td>
                <td
                  className={`${TABLE_CELL} text-right font-medium ${gainLossTextColor(delta)}`}
                >
                  {delta > 0 ? "+" : ""}
                  {money(delta)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableFrame>
    </Card>
  );
}
