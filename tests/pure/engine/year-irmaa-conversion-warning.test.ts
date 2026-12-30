/**
 * The year's IRMAA charge (`yearStartIrmaaCharge`) reads the conversion
 * inside the MAGI it read: the tax year two back (RR9), not this year's.
 * Self-derived on the 2026 joint table (> 218,000 the first tier, 1,148.40
 * a person; > 274,000 the second, 2,884.80).
 */
import { describe, expect, it } from "vitest";
import { yearStartIrmaaCharge } from "@/lib/pure/engine/projection-year-handlers/irmaa-charge";
import type { YearIncome } from "@/lib/pure/tax/year-income";
import { onePerson } from "../../fixtures/engine-people";
import { noteTexts } from "../../helpers/note-texts";
import { shippedTaxTables } from "../../helpers/tax-data";

const income = (magi: number, rothConversions: number): YearIncome => ({
  traditionalDraws: magi - rothConversions,
  rothConversions,
  rothTaxableGrowth: 0,
  wages: 0,
  realizedGains: 0,
  socialSecurity: { gross: 0, taxable: 0 },
});

/** 2028, MFJ, one person 65+, with 2026 and 2028's own income as given. */
function run2028(year2026: YearIncome, year2028: YearIncome) {
  const ctx = {
    input: {
      filingStatus: "MFJ",
      irmaaOnTopOfBudget: true,
      // The spouse turns 65 after 2028.
      people: [...onePerson(1960), ...onePerson(1970, 2)],
    },
  } as never;
  const state = {
    taxYears: new Map([
      [2026, year2026],
      [2028, year2028],
    ]),
    retirementSpendingSeedYear: 2026,
  } as never;
  const thisYear = {
    year: 2028,
    ssIncome: 0,
    setup: { year: 2028, spendingShare: 1, planShare: 1 },
    tables: {
      grownIrmaaBracketsForCheck: shippedTaxTables(2026).irmaaBrackets,
    },
  } as never;
  const charge = yearStartIrmaaCharge(ctx, state, thisYear)!;
  return { cost: charge.cost, warnings: noteTexts(charge.warnings) };
}

describe("yearStartIrmaaCharge: the conversion warning", () => {
  it("this year's conversion isn't taken out of 2026's MAGI", () => {
    // 2026: 300,000 with no conversion, the second tier. This year's
    // 100,000 conversion is in 2030's premiums, not 2028's: no warning
    // (taking it out of 2026's 300,000 would claim it crossed 218,000).
    const { cost, warnings } = run2028(
      income(300_000, 0),
      income(150_000, 100_000),
    );
    expect(cost).toBeCloseTo(2884.8, 2);
    expect(warnings.filter((w) => w.includes("Roth conversion"))).toEqual([]);
  });

  it("2026's own conversion that crossed a tier is named", () => {
    // 2026: 220,000 including a 20,000 conversion; 200,000 without it is
    // under 218,000, so the conversion bought the first tier.
    const { cost, warnings } = run2028(
      income(220_000, 20_000),
      income(50_000, 0),
    );
    expect(cost).toBeCloseTo(1148.4, 2);
    const [warning] = warnings.filter((w) => w.includes("Roth conversion"));
    expect(warning).toContain("the 2026 Roth conversion of $20,000");
    expect(warning).toContain("to each person's surcharge");
  });
});
