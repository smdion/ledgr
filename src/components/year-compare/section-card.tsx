/** One section of Compare Years: a card with a row per figure, both years and the change. */
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { TABLE_FIXED_CARD } from "@/components/ui/table-frame";
import { YEAR_COMPARE_WORDS } from "@/lib/config/display-labels/year-compare";
import type { CompareRow } from "@/lib/pure/net-worth/year-compare";
import { formatCurrency, formatPercent } from "@/lib/utils/format";

const HEAD = "text-muted px-3 py-2 text-right font-medium";
const CELL = "px-3 py-2 text-right";

/** A signed value, or a dash when there is nothing to compare. */
const signed = (value: number | null, format: (v: number) => string) =>
  value === null ? "\u2014" : `${value >= 0 ? "+" : ""}${format(value)}`;

const amount = (value: number | null) =>
  value === null ? YEAR_COMPARE_WORDS.notRecorded : formatCurrency(value);

export function SectionCard({
  title,
  reading,
  head = "Figure",
  columns,
  rows,
  children,
}: {
  title: string;
  /** The reading's key, where the section is a reading of its own. */
  reading?: string;
  head?: string;
  columns: { earlier: string; later: string };
  rows: CompareRow[];
  /** Notes above the table. */
  children?: ReactNode;
}) {
  return (
    <Card title={title} titleAs="h2" className="mb-6" reading={reading}>
      {children}
      <ScrollEdges>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th
                className={`text-muted py-2 pr-4 text-left font-medium ${TABLE_FIXED_CARD}`}
              >
                {head}
              </th>
              <th className={HEAD}>{columns.earlier}</th>
              <th className={HEAD}>{columns.later}</th>
              <th className={HEAD}>Change</th>
              <th className={HEAD}>Change %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-subtle border-b">
                <th
                  scope="row"
                  className={`py-2 pr-4 text-left font-medium ${TABLE_FIXED_CARD}`}
                >
                  {row.label}
                </th>
                <td className={CELL}>{amount(row.earlier)}</td>
                <td className={CELL}>{amount(row.later)}</td>
                <td className={CELL}>{signed(row.change, formatCurrency)}</td>
                <td className={CELL}>
                  {signed(row.changePercent, (v) => formatPercent(v, 1))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollEdges>
    </Card>
  );
}
