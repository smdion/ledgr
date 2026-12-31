/**
 * The income tax rate tables (IRC § 1(j), each year's Rev. Proc.) and the tax they give: the one
 * calculation the Taxes page and the Projection share. Withholding reads its own table
 * (`withholding-tables.ts`).
 */
import type { FilingStatusKey } from "../../config/filing-status";
import { storedYearOf } from "./stored-year";

/** One rate-table row: `baseTax` plus `rate` of taxable income over `threshold`. */
export type RateTableRow = { threshold: number; baseTax: number; rate: number };

/** Each tax-data year's rate tables, by filing status. */
export type RateTables = Record<
  number,
  Partial<Record<FilingStatusKey, RateTableRow[]>>
>;

/** The rate table a stored tax year reads. A year added by hand has none of its own: it reads the
 *  newest one before it, as the rest of that year is copied forward. */
export function rateTableFor(
  tables: RateTables,
  year: number,
  status: FilingStatusKey,
): RateTableRow[] | undefined {
  const years = Object.keys(tables)
    .map(Number)
    .sort((a, b) => a - b);
  return years.length === 0
    ? undefined
    : tables[storedYearOf(years, year)]?.[status];
}

/** Income tax on `taxableIncome` (after the deductions), unrounded, and the rate its last dollar
 *  is taxed at (0 with none). */
export function incomeTaxOn(
  taxableIncome: number,
  table: readonly RateTableRow[],
): { tax: number; marginalRate: number } {
  const row = table.findLast((r) => taxableIncome > r.threshold);
  return row
    ? {
        tax: row.baseTax + (taxableIncome - row.threshold) * row.rate,
        marginalRate: row.rate,
      }
    : { tax: 0, marginalRate: 0 };
}
