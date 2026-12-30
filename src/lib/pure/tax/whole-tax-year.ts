/** A stored tax year is whole: every limit Ledgr knows, and each filing status's withholding (both
 *  Step 2(c) tables), capital gains and IRMAA table. Every reader relies on it, so a save that
 *  would leave a year without a figure is refused. */
import { filingStatusLabel } from "@/lib/config/display-labels/filing-statuses";
import {
  TAX_TABLE_ROWS,
  type FilingStatusKey,
} from "@/lib/config/filing-status";
import { TAX_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";
import { storedYearFor } from "@/lib/pure/tax/stored-year";
import { formatList } from "@/lib/utils/format-list";

type StatusTable = {
  filingStatus: FilingStatusKey;
  brackets: readonly unknown[];
};

/** One tax year's rows, a list for each yearly table. */
export type TaxYearRows = {
  contribution_limits: readonly { limitType: string }[];
  tax_brackets: readonly (StatusTable & { w4Checkbox: boolean })[];
  ltcg_brackets: readonly StatusTable[];
  irmaa_brackets: readonly StatusTable[];
};

/** The figures a year's rows lack, by name; an empty table is missing. */
export function missingFigures(year: TaxYearRows): string[] {
  const limits = new Set(year.contribution_limits.map((r) => r.limitType));
  const tables: { name: string; rows: readonly StatusTable[] }[] = [
    {
      name: "withholding table",
      rows: year.tax_brackets.filter((t) => !t.w4Checkbox),
    },
    {
      name: "withholding table (W-4 box 2(c))",
      rows: year.tax_brackets.filter((t) => t.w4Checkbox),
    },
    { name: "capital gains table", rows: year.ltcg_brackets },
    { name: "Medicare surcharge (IRMAA) table", rows: year.irmaa_brackets },
  ];
  return [
    ...TAX_LIMIT_KEYS.filter((k) => !limits.has(k.key)).map(
      (k) => `${k.group}: ${k.label}`,
    ),
    ...tables.flatMap(({ name, rows }) =>
      TAX_TABLE_ROWS.filter(
        (status) =>
          !rows.some((t) => t.filingStatus === status && t.brackets.length > 0),
      ).map((status) => `${filingStatusLabel(status)} ${name}`),
    ),
  ];
}

/** Why a save of `taxYear` is refused, naming what the year would lack; null when it is whole. */
export function taxYearRefusal(
  taxYear: number,
  year: TaxYearRows,
): string | null {
  const missing = missingFigures(year).map((name) => `"${name}"`);
  if (missing.length === 0) return null;
  return `The ${taxYear} tax data would be missing ${formatList(missing)}. A tax year is saved whole, or not at all.`;
}

/** The rows a year lacks in one table, each from the nearest stored year that has it: the newest
 *  before `taxYear`, else the oldest after it. `keyOf` names a row within its year. */
export function rowsToCopy<R extends { taxYear: number }>(
  rows: readonly R[],
  taxYear: number,
  keyOf: (row: R) => string,
): R[] {
  const byKey = new Map<string, R[]>();
  for (const row of [...rows].sort((a, b) => a.taxYear - b.taxYear))
    byKey.set(keyOf(row), [...(byKey.get(keyOf(row)) ?? []), row]);
  return [...byKey.values()].flatMap((stored) =>
    stored.some((r) => r.taxYear === taxYear)
      ? []
      : [
          storedYearFor(
            stored.slice(0, -1),
            stored.at(-1)!,
            (r) => r.taxYear,
            taxYear,
          ),
        ],
  );
}
