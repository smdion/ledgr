/**
 * The shipped tax data (tax-data/us-federal/, one file a year) as the row shapes
 * tests use — the one source the database is reconciled from.
 */
import * as fs from "fs";
import * as path from "path";
import {
  TAX_DATA_DIR,
  readTaxDataDir,
  type TaxDataFile,
  type TaxDataYear,
} from "@/lib/db/migrate/reference-reconcile-core";
import {
  filingRules,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import type { RateTableRow, RateTables } from "@/lib/pure/tax/rate-tables";

/** The repo's tax data (one file a year), assembled as installs read it. */
export function readTaxData(): TaxDataFile {
  return readTaxDataDir(fs, path.resolve(__dirname, "../..", TAX_DATA_DIR));
}

const years = (): [number, TaxDataYear][] =>
  Object.entries(readTaxData().years).map(([y, d]) => [Number(y), d]);

/** `contribution_limits` rows. */
export function taxDataLimits(): {
  taxYear: number;
  limitType: string;
  value: number;
}[] {
  return years().flatMap(([taxYear, d]) =>
    Object.entries(d.limits).map(([limitType, l]) => ({
      taxYear,
      limitType,
      value: l.value,
    })),
  );
}

/** `contribution_limits` as `"year:limit_type" → value`. */
export function taxDataLimitMap(): Map<string, number> {
  return new Map(
    taxDataLimits().map((r) => [`${r.taxYear}:${r.limitType}`, r.value]),
  );
}

/** One shipped year's limits, by name. */
export function shippedLimits(year = 2026): Record<string, number> {
  return Object.fromEntries(
    taxDataLimits()
      .filter((l) => l.taxYear === year)
      .map((l) => [l.limitType, l.value]),
  );
}

/** `tax_brackets` rows. */
export function taxDataWithholding(): {
  taxYear: number;
  filingStatus: string;
  w4Checkbox: boolean;
  brackets: { threshold: number; baseWithholding: number; rate: number }[];
}[] {
  return years().flatMap(([taxYear, d]) =>
    Object.entries(d.withholding.tables).flatMap(([filingStatus, t]) =>
      (["standard", "checkbox"] as const).map((kind) => ({
        taxYear,
        filingStatus,
        w4Checkbox: kind === "checkbox",
        brackets: t[kind] as {
          threshold: number;
          baseWithholding: number;
          rate: number;
        }[],
      })),
    ),
  );
}

/** The shipped income tax rate tables, by year. */
export function shippedRateTables(): RateTables {
  return Object.fromEntries(
    years().map(([taxYear, d]) => [taxYear, d.incomeTax?.brackets ?? {}]),
  );
}

/** One shipped year's income tax rate table; a surviving spouse reads the joint one. */
export function shippedRateTable(
  status: ReturnFilingStatus,
  year = 2026,
): RateTableRow[] {
  const table = shippedRateTables()[year]?.[filingRules(status).survivorRow];
  if (!table) throw new Error(`no ${year} ${status} rate table`);
  return table;
}

/** `ltcg_brackets` / `irmaa_brackets` rows. */
export function taxDataBrackets(section: "ltcg" | "irmaa"): {
  taxYear: number;
  filingStatus: string;
  brackets: unknown[];
}[] {
  return years().flatMap(([taxYear, d]) =>
    Object.entries(d[section]?.brackets ?? {}).map(
      ([filingStatus, brackets]) => ({ taxYear, filingStatus, brackets }),
    ),
  );
}

/** The engine's yearly tax tables for one year of the
 *  shipped file, in the shapes `distributionTaxRates` takes — pinned to a year (default 2026)
 *  so a new data release doesn't move every engine test. */
export function shippedTaxTables(year = 2026): {
  ltcgBrackets: Record<string, { threshold: number | null; rate: number }[]>;
  irmaaBrackets: Record<
    string,
    { magiThreshold: number; annualSurcharge: number }[]
  >;
} {
  const d = readTaxData().years[String(year)];
  if (!d?.ltcg || !d.irmaa)
    throw new Error(`The tax-data file has no complete ${year}`);
  return {
    ltcgBrackets: d.ltcg.brackets as Record<
      string,
      { threshold: number | null; rate: number }[]
    >,
    irmaaBrackets: d.irmaa.brackets as Record<
      string,
      { magiThreshold: number; annualSurcharge: number }[]
    >,
  };
}
