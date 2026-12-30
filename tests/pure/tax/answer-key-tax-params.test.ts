/**
 * Answer key, TAX-24: which stored tax year, and which filing status's
 * table, a year's tax reads. Worked by hand, never read from `src/`.
 * Invented tables only: each table's first threshold is its tax year, so
 * a figure names the year it came from.
 *
 * The rules, and where they come from:
 * - A year reads the newest stored tax year at or before it; a year
 *   before every stored year reads the oldest (CALCULATIONS TAX-23, Rule
 *   and Gaps).
 * - The paycheck reads a picked year's tables (none stored: shown
 *   empty), else the as-of year's, else the newest stored year before it,
 *   else the oldest (CALCULATIONS TAX-24, Gaps).
 * - A year whose limits are stored before its Pub 15-T reads the newest
 *   complete year's withholding tables at or before it (CALCULATIONS
 *   PAY-06, Gaps).
 * - The projection resolves its newest year and each stored year from the
 *   as-of year up to it. A stored year missing a table is kept, and reads
 *   that table as the paycheck does (CALCULATIONS TAX-24, Gaps).
 * - A qualifying surviving spouse withholds on the married filing jointly
 *   table (Form W-4 (2026), Step 1(c): "Married filing jointly or
 *   Qualifying surviving spouse").
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  resolvePaycheckTaxParams,
  resolveTaxParams,
  type TaxParamsRowSets,
} from "@/lib/pure/tax/resolve-tax-params";
import { resolveTaxYear } from "@/lib/pure/tax/resolve-tax-year";
import { TAX_TABLE_ROWS } from "@/lib/config/filing-status";

/** Each status's own withholding rate, so a table names its status. */
const RATE: Record<string, number> = { MFJ: 0.1, Single: 0.2, HOH: 0.3 };

/** Stored years: limits for each of `years`, and every table complete in
 *  each, except the withholding statuses `withholding` gives a year. */
function stored(
  years: readonly number[],
  withholding: Record<number, readonly string[]> = {},
): TaxParamsRowSets {
  const statuses = (y: number) => withholding[y] ?? TAX_TABLE_ROWS;
  return {
    vintage: years.map((taxYear) => ({ taxYear, version: 1 })),
    contributionLimits: years.map((taxYear) => ({
      taxYear,
      limitType: "standard_deduction_mfj",
      value: taxYear,
    })),
    withholdingBrackets: years.flatMap((taxYear) =>
      statuses(taxYear).map((filingStatus) => ({
        taxYear,
        filingStatus,
        w4Checkbox: false,
        brackets: [
          { threshold: taxYear, baseWithholding: 0, rate: RATE[filingStatus]! },
        ],
      })),
    ),
    ltcgBrackets: years.flatMap((taxYear) =>
      TAX_TABLE_ROWS.map((filingStatus) => ({
        taxYear,
        filingStatus,
        brackets: [{ threshold: null, rate: 0 }],
      })),
    ),
    irmaaBrackets: years.flatMap((taxYear) =>
      TAX_TABLE_ROWS.map((filingStatus) => ({
        taxYear,
        filingStatus,
        brackets: [{ magiThreshold: taxYear, annualSurcharge: 0 }],
      })),
    ),
  };
}

const yearOf = (r: { resolvedYear: number } | null) => r?.resolvedYear ?? NaN;

function projection(
  rows: TaxParamsRowSets,
  status: Parameters<typeof resolveTaxYear>[0],
  asOfYear: number,
) {
  return resolveTaxYear(
    status,
    [],
    null,
    rows.vintage,
    rows.contributionLimits,
    rows.withholdingBrackets,
    rows.ltcgBrackets,
    rows.irmaaBrackets,
    asOfYear,
    // Each limits year's own rate table, named like the withholding ones.
    Object.fromEntries(
      rows.vintage.map(({ taxYear }) => [
        taxYear,
        Object.fromEntries(
          TAX_TABLE_ROWS.map((s) => [
            s,
            [{ threshold: taxYear, baseTax: 0, rate: RATE[s]! }],
          ]),
        ),
      ]),
    ),
  );
}

describe("answer key: the year's tax parameters (TAX-24)", () => {
  // Stored 2029 and 2031. No year asked: the newest, 2031. 2030 reads
  // 2029, the newest at or before it; 2027, before both, the oldest, 2029.
  it("tax/TAX24-year [TAX-24] the newest stored year at or before, else the oldest: 2031, 2029, 2029", () => {
    const rows = stored([2029, 2031]);
    cents(
      {
        newest: yearOf(resolveTaxParams(rows)),
        between: yearOf(resolveTaxParams(rows, 2030)),
        before: yearOf(resolveTaxParams(rows, 2027)),
      },
      { newest: 2031, between: 2029, before: 2029 },
    );
  });

  // The same years. As of 2030: 2029. As of 2033: 2031. As of 2027:
  // 2029, the oldest. Picked 2031: 2031. Picked 2030, not stored: none.
  it("tax/TAX24-paycheck [TAX-24] the paycheck's year: picked, else the as-of year's, else before, else the oldest", () => {
    const rows = stored([2029, 2031]);
    const picked2030 = resolvePaycheckTaxParams(rows, 2030, 2030);
    cents(
      {
        asOf2030: yearOf(resolvePaycheckTaxParams(rows, 2030)),
        asOf2033: yearOf(resolvePaycheckTaxParams(rows, 2033)),
        asOf2027: yearOf(resolvePaycheckTaxParams(rows, 2027)),
        picked2031: yearOf(resolvePaycheckTaxParams(rows, 2030, 2031)),
        picked2030Empty: picked2030 === null ? 1 : 0,
      },
      {
        asOf2030: 2029,
        asOf2033: 2031,
        asOf2027: 2029,
        picked2031: 2031,
        picked2030Empty: 1,
      },
    );
  });

  // 2031's limits are stored, but its withholding has the MFJ table only:
  // not complete. 2031 keeps its limits (2031) and reads 2029's tables.
  it("tax/TAX24-withholding [TAX-24] limits ahead of the Pub 15-T read the newest complete tables before: 2029", () => {
    const r = resolvePaycheckTaxParams(
      stored([2029, 2031], { 2031: ["MFJ"] }),
      2031,
    );
    cents(
      {
        year: r.resolvedYear,
        limit: r.limits["standard_deduction_mfj"] ?? NaN,
        withholding: r.sectionYears.withholding ?? NaN,
        table: r.withholdingBrackets?.["Single"]?.false[0]?.threshold ?? NaN,
      },
      { year: 2031, limit: 2031, withholding: 2029, table: 2029 },
    );
  });

  // Each status reads its own table: HOH 30%, Single 20%. A qualifying
  // surviving spouse reads the MFJ table, 10%.
  it("tax/TAX24-status [TAX-24] each filing status's own rate table; QSS reads MFJ's", () => {
    const rows = stored([2031]);
    const rate = (s: Parameters<typeof resolveTaxYear>[0]) =>
      projection(rows, s, 2031).bracketData[0]?.rate ?? NaN;
    cents(
      { hoh: rate("HOH"), single: rate("Single"), qss: rate("QSS") },
      { hoh: 0.3, single: 0.2, qss: 0.1 },
    );
  });

  // Stored 2029, 2030 and 2031, as of 2029: the newest is 2031, and the
  // years before it from the as-of year are 2029 and 2030.
  it("tax/TAX24-earlier [TAX-24] the projection's newest year and each stored year from the as-of year: 2031; 2029, 2030", () => {
    const r = projection(stored([2029, 2030, 2031]), "MFJ", 2029);
    cents(
      {
        newest: r.latestTaxYear,
        count: r.earlierTaxYears.length,
        first: r.earlierTaxYears[0]?.latestTaxYear ?? NaN,
        second: r.earlierTaxYears[1]?.latestTaxYear ?? NaN,
      },
      { newest: 2031, count: 2, first: 2029, second: 2030 },
    );
  });

  // The same years, but 2030's withholding has the MFJ table only. 2030 is
  // kept with its own limits (2030). Its withholding year is the newest
  // complete year at or before it, 2029, as the paycheck reads it, and its
  // rate table is that year's.
  it("tax/TAX24-borrow [TAX-24] a stored year missing a table is kept and reads it from the kept year before: 2030 reads 2029's", () => {
    const r = projection(
      stored([2029, 2030, 2031], { 2030: ["MFJ"] }),
      "MFJ",
      2029,
    );
    const second = r.earlierTaxYears[1];
    cents(
      {
        count: r.earlierTaxYears.length,
        first: r.earlierTaxYears[0]?.latestTaxYear ?? NaN,
        second: second?.latestTaxYear ?? NaN,
        limit: second?.limitsMap["standard_deduction_mfj"] ?? NaN,
        withholding: second?.sectionYears.withholding ?? NaN,
        table: second?.bracketData[0]?.threshold ?? NaN,
      },
      {
        count: 2,
        first: 2029,
        second: 2030,
        limit: 2030,
        withholding: 2029,
        table: 2029,
      },
    );
  });
});
