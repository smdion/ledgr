/**
 * A tax year is saved whole or not at all: what a year lacks is named, every year Ledgr
 * ships is whole, and a new year takes each figure from the nearest stored year that has it.
 */
import { describe, expect, it } from "vitest";
import {
  missingFigures,
  rowsToCopy,
  taxYearRefusal,
  type TaxYearRows,
} from "@/lib/pure/tax/whole-tax-year";
import {
  readTaxData,
  taxDataBrackets,
  taxDataLimits,
  taxDataWithholding,
} from "../../helpers/tax-data";

const shippedYear = (taxYear: number): TaxYearRows => {
  const of = <R extends { taxYear: number }>(rows: R[]) =>
    rows.filter((r) => r.taxYear === taxYear);
  return {
    contribution_limits: of(taxDataLimits()),
    tax_brackets: of(taxDataWithholding()) as TaxYearRows["tax_brackets"],
    ltcg_brackets: of(taxDataBrackets("ltcg")) as TaxYearRows["ltcg_brackets"],
    irmaa_brackets: of(
      taxDataBrackets("irmaa"),
    ) as TaxYearRows["irmaa_brackets"],
  };
};

describe("missingFigures", () => {
  it.each(Object.keys(readTaxData().years).map(Number))(
    "the %i Ledgr ships is whole",
    (year) => {
      expect(missingFigures(shippedYear(year))).toEqual([]);
      expect(taxYearRefusal(year, shippedYear(year))).toBeNull();
    },
  );

  it("names a missing limit by its card and label", () => {
    const year = shippedYear(2026);
    expect(
      missingFigures({
        ...year,
        contribution_limits: year.contribution_limits.filter(
          (r) =>
            r.limitType !== "ira_limit" &&
            r.limitType !== "child_tax_credit_per_child",
        ),
      }),
    ).toEqual(["IRA: Annual limit", "Child tax credit: Per child under 17"]);
  });

  it("names each missing table, and an empty one", () => {
    const year = shippedYear(2026);
    expect(
      missingFigures({
        ...year,
        tax_brackets: year.tax_brackets.flatMap((t) =>
          t.filingStatus !== "Single"
            ? [t]
            : t.w4Checkbox
              ? []
              : [{ ...t, brackets: [] }],
        ),
        ltcg_brackets: year.ltcg_brackets.filter(
          (t) => t.filingStatus !== "MFJ",
        ),
        irmaa_brackets: [],
      }),
    ).toEqual([
      "Single withholding table",
      "Single withholding table (W-4 box 2(c))",
      "Married filing jointly capital gains table",
      "Married filing jointly Medicare surcharge (IRMAA) table",
      "Single Medicare surcharge (IRMAA) table",
      "Head of household Medicare surcharge (IRMAA) table",
    ]);
  });

  it("ignores a limit Ledgr doesn't know", () => {
    const year = shippedYear(2026);
    expect(
      missingFigures({
        ...year,
        contribution_limits: [
          ...year.contribution_limits,
          { limitType: "household_own_cap" },
        ],
      }),
    ).toEqual([]);
  });
});

describe("taxYearRefusal", () => {
  it("says what the year would lack", () => {
    const year = shippedYear(2026);
    expect(
      taxYearRefusal(2030, {
        ...year,
        contribution_limits: year.contribution_limits.filter(
          (r) => r.limitType !== "ira_limit",
        ),
      }),
    ).toBe(
      'The 2030 tax data would be missing "IRA: Annual limit". A tax year is saved whole, or not at all.',
    );
  });
});

describe("rowsToCopy", () => {
  const row = (taxYear: number, key: string) => ({ taxYear, key });
  const copied = (rows: ReturnType<typeof row>[], year: number) =>
    rowsToCopy(rows, year, (r) => r.key);

  it("copies the newest year before it, row by row, and only what it lacks", () => {
    const rows = [
      row(2025, "a"),
      row(2026, "a"),
      row(2026, "b"),
      row(2028, "b"),
      row(2025, "c"),
    ];
    expect(copied(rows, 2028)).toEqual([row(2026, "a"), row(2025, "c")]);
  });

  it("a year before every stored one copies the oldest", () => {
    expect(copied([row(2026, "a"), row(2025, "a")], 2020)).toEqual([
      row(2025, "a"),
    ]);
  });
});
