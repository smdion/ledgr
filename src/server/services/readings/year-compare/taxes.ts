/** The comparison's Taxes section: what Historical has for each year's income and tax, and each
 *  year end's investments by how they are taxed. */
import { incomeEstimateSays } from "@/lib/config/display-labels/year-compare-rows";
import type { CompareSection } from "@/lib/pure/net-worth/year-compare";
import { taxRows } from "@/lib/pure/net-worth/year-compare-taxes";
import type { HistoricalRow } from "./net-worth";

type TaxRow = ReturnType<typeof taxRows>[number]["name"];

/** `payNotes` name each job this year's gross income leaves out. */
export function taxesSection(
  years: Record<"earlier" | "later", HistoricalRow | null>,
  payNotes: string[],
): CompareSection<TaxRow> {
  const open = [years.earlier, years.later]
    .filter((row) => row !== null)
    .filter((row) => row.isCurrent || row.notClosed);
  return {
    title: "Taxes",
    rows: taxRows(years),
    notes: open.some((row) => row.isCurrent) ? payNotes : [],
    about: open
      .filter((row) => row.grossIncome !== null)
      .map((row) => incomeEstimateSays(row.year)),
  };
}
