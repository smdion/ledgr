/** One section of Compare Years: a card with a row per figure, both years and the change. */
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { TABLE_FIXED_CARD } from "@/components/ui/table-frame";
import {
  compareYearLabel,
  YEAR_COMPARE_WORDS,
} from "@/lib/config/display-labels/year-compare";
import type {
  ComparePair,
  CompareRow,
  CompareSection,
} from "@/lib/pure/net-worth/year-compare";
import {
  formatCurrency,
  formatPercent,
  maskAmountsInText,
} from "@/lib/utils/format";
import { formatPoints } from "@/lib/utils/percent";

const HEAD = "text-muted px-3 py-2 text-right font-medium";
const CELL = "px-3 py-2 text-right";

/** A signed value, or a dash when there is nothing to compare. */
const signed = (value: number | null, format: (v: number) => string) =>
  value === null ? "\u2014" : `${value >= 0 ? "+" : ""}${format(value)}`;

function FigureRow({ row }: { row: CompareRow }) {
  const isRate = row.unit === "rate";
  const figure = (side: "earlier" | "later") => {
    const value = row[side];
    if (value !== null)
      return isRate ? formatPercent(value, 1) : formatCurrency(value);
    return row.noFigure?.[side] ? "\u2014" : YEAR_COMPARE_WORDS.notRecorded;
  };
  return (
    <tr className="border-subtle border-b">
      <th
        scope="row"
        className={`py-2 pr-4 text-left font-medium ${TABLE_FIXED_CARD}`}
      >
        {row.label}
      </th>
      <td className={CELL}>{figure("earlier")}</td>
      <td className={CELL}>{figure("later")}</td>
      <td className={CELL}>
        {isRate && row.change !== null
          ? formatPoints(row.change, true)
          : signed(row.change, formatCurrency)}
      </td>
      <td className={CELL}>
        {signed(row.changePercent, (v) => formatPercent(v, 1))}
      </td>
    </tr>
  );
}

export function SectionCard({
  section,
  pair,
}: {
  section: CompareSection;
  pair: ComparePair;
}) {
  return (
    <Card title={section.title} titleAs="h2" className="mb-6">
      <StoredDataNotes notes={section.notes} />
      <CompareTable
        columns={
          section.columns ?? {
            earlier: compareYearLabel(pair.earlier),
            later: compareYearLabel(pair.later),
          }
        }
        rows={section.rows}
        groups={section.groups}
      />
      {section.about.map((line) => (
        <p key={line} className="text-muted mt-1 text-xs">
          {maskAmountsInText(line)}
        </p>
      ))}
      {section.see && (
        <p className="text-muted mt-1 text-xs">
          {section.see.says}{" "}
          <Link
            href={section.see.href}
            className="text-blue-600 hover:underline print:hidden"
          >
            Open the {section.see.page}
          </Link>
        </p>
      )}
    </Card>
  );
}

/** A row per figure, with both years and the change, then each group's rows under its title. */
export function CompareTable({
  head = "Figure",
  columns,
  changes: [change, changePercent] = ["Change", "Change %"],
  rows,
  groups,
}: {
  /** What each row is. */
  head?: string;
  columns: { earlier: string; later: string };
  /** The headings of the change and its percent. */
  changes?: readonly [string, string];
} & Pick<CompareSection, "rows" | "groups">) {
  return (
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
            <th className={HEAD}>{change}</th>
            <th className={HEAD}>{changePercent}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <FigureRow key={row.name} row={row} />
          ))}
        </tbody>
        {groups?.map(({ id, title, rows: own }) => (
          <tbody key={id} className="print:break-inside-avoid">
            <tr className="border-subtle border-b">
              <th
                scope="rowgroup"
                colSpan={5}
                className="pt-4 pb-2 text-left font-semibold"
              >
                {/* The cell spans every column, so the name itself stays put. */}
                <span className="max-md:sticky max-md:left-0 max-md:inline-block max-md:max-w-[75vw]">
                  {title}
                </span>
              </th>
            </tr>
            {own.map((row) => (
              <FigureRow key={row.name} row={row} />
            ))}
          </tbody>
        ))}
      </table>
    </ScrollEdges>
  );
}
