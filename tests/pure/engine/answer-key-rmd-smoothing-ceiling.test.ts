/**
 * Answer key, RMD smoothing's ceiling (RET-10): with Roth conversions off,
 * smoothing converts up to its own ceiling (its saved one, else the year's
 * Bracket Ceiling) and no higher; a saved conversion rate, or a
 * Bracket Ceiling above a saved smoothing ceiling, doesn't lift it. With
 * conversions on, the household's own conversion stays the floor. Every
 * figure is worked by hand from the 2026 tables, never read from `src/`.
 * Invented households only.
 *
 * Citations: Rev. Proc. 2025-32 § 4.01 (2026 rate schedules: MFJ 12% to
 * taxable 100,800, 22% to 211,400, 24% to 403,550; Single 12% to 50,400,
 * 22% to 105,700, 24% to 201,775), § 4.14(1) (standard deduction $32,200
 * MFJ, $16,100 Single). A band's gross-income top is its taxable top plus
 * the deduction: MFJ 12% 133,000, 22% 243,600, 24% 435,750; Single 12%
 * 66,500, 22% 121,800, 24% 217,875. How far smoothing converts is owner
 * design.
 *
 * The inputs pass through `resolveDecumulationConfig` and
 * `conversionRoutingInputs` as `tax-year-settlement` passes them, so a
 * year's own rate or ceiling row is read as the engine reads it.
 */
import { describe, expect, it } from "vitest";
import { readTaxData } from "../../helpers/tax-data";
import { performRothConversion } from "@/lib/pure/engine/roth-conversion";
import {
  conversionRate,
  conversionRoutingInputs,
} from "@/lib/pure/engine/conversion-room";
import { resolveDecumulationConfig } from "@/lib/pure/engine/override-resolution";
import { accountBalancesFromTaxBuckets } from "../fixtures/tax-bucket-split";
import { conversionParts, partsExclusion } from "../fixtures/conversion-parts";
import { makeDecumulationDefaults } from "../fixtures/engine-fixtures";
import type { WithholdingBracket } from "@/lib/pure/engine/tax-estimation";
import type { TaxBuckets } from "@/lib/pure/accounts/account-balances.types";
import type { DecumulationOverride } from "@/lib/pure/engine/types";

const y2026 = readTaxData().years["2026"]!;
const tables = {
  MFJ: {
    brackets: y2026.withholding.tables.MFJ!.standard as WithholdingBracket[],
    deduction: 32_200,
  },
  Single: {
    brackets: y2026.withholding.tables.Single!.standard as WithholdingBracket[],
    deduction: 16_100,
  },
};

/** A household's saved settings: the conversions switch, its conversion rate, its Bracket
 *  Ceiling, smoothing's own ceiling (unset follows the Bracket Ceiling) and year rows. */
type Saved = {
  conversions: boolean;
  rate?: number;
  ceiling: number;
  smoothingCeiling?: number;
  overrides?: DecumulationOverride[];
};

/** One 2040 year: `traditional` of Traditional draws and no other income, 2,000,000 of
 *  Traditional and 400,000 of brokerage (at cost) to pay the tax; `smoothing` is the year's
 *  smoothing target (none: smoothing off). */
function yearOf(
  filing: keyof typeof tables,
  traditional: number,
  smoothing: number | undefined,
  saved: Saved,
) {
  const plan = makeDecumulationDefaults({
    distributionTaxRates: {
      rothBracketOverlay: true,
      enableRothConversions: saved.conversions,
      rothConversionTarget: saved.rate,
      rothBracketTarget: saved.ceiling,
    } as ReturnType<typeof makeDecumulationDefaults>["distributionTaxRates"],
    rmdSmoothingEnabled: smoothing !== undefined,
    rmdSmoothingMaxBracketTarget: saved.smoothingCeiling,
  });
  const config = resolveDecumulationConfig(2040, plan, saved.overrides ?? []);
  const taxRates = plan.distributionTaxRates;
  const balances: TaxBuckets = {
    preTax: 2_000_000,
    taxFree: 0,
    hsa: 0,
    afterTax: 400_000,
    afterTaxBasis: 400_000,
  };
  const accountBalance = accountBalancesFromTaxBuckets(balances);
  const parts = conversionParts(balances, accountBalance);
  const nonRetirement = partsExclusion(parts);
  const { conversionTarget } = conversionRoutingInputs(config, taxRates, [
    balances,
    accountBalance,
    nonRetirement,
  ]);
  const { brackets, deduction } = tables[filing];
  return performRothConversion({
    enableRothConversions: taxRates.enableRothConversions,
    taxBrackets: brackets,
    taxMultiplier: 1,
    standardDeduction: deduction,
    rothConversionTarget: conversionRate(config, taxRates),
    rothBracketTarget: conversionTarget,
    totalTraditionalWithdrawal: traditional,
    socialSecurity: { gross: 0, taxable: 0 },
    wages: 0,
    brokerageGainsPortion: 0,
    rothTaxableGrowth: 0,
    filingStatus: filing,
    balances,
    accountBalance,
    nonRetirement,
    parts,
    rmdSmoothing:
      smoothing === undefined
        ? undefined
        : { target: smoothing, ceiling: config.rmdSmoothingMaxBracketTarget },
  });
}

// MFJ, Traditional draws 50,000, a 120,000 smoothing target: it needs income 170,000, in the 22%
// band (top 243,600). Under 12% (top 133,000) the room is 83,000; under 22%, 193,600.
const mfj = (saved: Saved, smoothing = 120_000) =>
  yearOf("MFJ", 50_000, smoothing, saved);
// Single, Traditional draws 30,000, a 50,000 target: it needs income 80,000, in the 22% band
// (top 121,800). Under 12% (top 66,500) the room is 36,500.
const single = (saved: Saved) => yearOf("Single", 30_000, 50_000, saved);

const expectConverted = (
  r: ReturnType<typeof yearOf>,
  converted: number,
  shortfall?: number,
) => {
  expect(r.rothConversionAmount).toBe(converted);
  expect(r.rmdSmoothingShortfall).toBe(shortfall);
};

describe("answer key: conversions off, smoothing stops at its own ceiling", () => {
  it("ret/RMDSM-1 [RET-10] nothing saved but a 12% Bracket Ceiling: 83,000", () => {
    expectConverted(mfj({ conversions: false, ceiling: 0.12 }), 83_000, 37_000);
  });

  it("ret/RMDSM-2 [RET-10] smoothing's 12% under a 22% Bracket Ceiling: 83,000", () => {
    expectConverted(
      mfj({ conversions: false, ceiling: 0.22, smoothingCeiling: 0.12 }),
      83_000,
      37_000,
    );
  });

  it("ret/RMDSM-3 [RET-10] a 22% rate saved, smoothing follows the 12% Bracket Ceiling: 83,000", () => {
    expectConverted(
      mfj({ conversions: false, rate: 0.22, ceiling: 0.12 }),
      83_000,
      37_000,
    );
  });

  it("ret/RMDSM-4 [RET-10] a 22% rate saved, smoothing's own 12%: 83,000", () => {
    expectConverted(
      mfj({
        conversions: false,
        rate: 0.22,
        ceiling: 0.12,
        smoothingCeiling: 0.12,
      }),
      83_000,
      37_000,
    );
  });

  it("ret/RMDSM-5 [RET-10] smoothing's own 22% above a 12% rate and Bracket Ceiling: 120,000", () => {
    expectConverted(
      mfj({
        conversions: false,
        rate: 0.12,
        ceiling: 0.12,
        smoothingCeiling: 0.22,
      }),
      120_000,
      0,
    );
  });

  it("ret/RMDSM-6 [RET-10] smoothing follows a 22% Bracket Ceiling: 120,000", () => {
    expectConverted(mfj({ conversions: false, ceiling: 0.22 }), 120_000, 0);
  });

  it("ret/RMDSM-7 [RET-10] a rate of 0 still stops smoothing", () => {
    expectConverted(
      mfj({
        conversions: false,
        rate: 0,
        ceiling: 0.22,
        smoothingCeiling: 0.24,
      }),
      0,
      120_000,
    );
  });

  it("ret/RMDSM-8 [RET-10] a year's own 24% rate (2035 row) doesn't lift it: 83,000", () => {
    expectConverted(
      mfj({
        conversions: false,
        ceiling: 0.12,
        overrides: [{ year: 2035, rothConversionTarget: 0.24 }],
      }),
      83_000,
      37_000,
    );
  });

  it("ret/RMDSM-9 [RET-10] a year's own 12% smoothing ceiling (2035 row) under a 22% rate: 83,000", () => {
    expectConverted(
      mfj({
        conversions: false,
        rate: 0.22,
        ceiling: 0.12,
        smoothingCeiling: 0.22,
        overrides: [{ year: 2035, rmdSmoothingMaxBracketTarget: 0.12 }],
      }),
      83_000,
      37_000,
    );
  });

  it("ret/RMDSM-10 [RET-10] a year's own 22% Bracket Ceiling (2035 row): the unset smoothing ceiling follows it, 120,000", () => {
    expectConverted(
      mfj({
        conversions: false,
        ceiling: 0.12,
        overrides: [{ year: 2035, rothBracketTarget: 0.22 }],
      }),
      120_000,
      0,
    );
  });

  it("ret/RMDSM-11 [RET-10] smoothing off: nothing converts with conversions off, a rate saved", () => {
    expectConverted(
      yearOf("MFJ", 50_000, undefined, {
        conversions: false,
        rate: 0.22,
        ceiling: 0.12,
      }),
      0,
    );
  });

  it("ret/RMDSM-12 [RET-10] a target exactly the 12% room converts all of it, to the cent", () => {
    // 50,000 + 83,000 = 133,000, the 12% band's top: it fits smoothing's own 12%.
    expectConverted(
      mfj(
        { conversions: false, ceiling: 0.22, smoothingCeiling: 0.12 },
        83_000,
      ),
      83_000,
      0,
    );
  });

  it("ret/RMDSM-13 [RET-10] income at the 12% band's top: smoothing's own 12% has no room", () => {
    // Traditional draws 133,000 fill the 12% band; a 24% rate saved doesn't lift smoothing.
    expectConverted(
      yearOf("MFJ", 133_000, 50_000, {
        conversions: false,
        rate: 0.24,
        ceiling: 0.12,
      }),
      0,
      50_000,
    );
  });

  it("ret/RMDSM-14 [RET-10] income at the 12% band's top: smoothing's own 22% converts the target", () => {
    // 133,000 + 50,000 = 183,000, under the 22% top of 243,600.
    expectConverted(
      yearOf("MFJ", 133_000, 50_000, {
        conversions: false,
        ceiling: 0.12,
        smoothingCeiling: 0.22,
      }),
      50_000,
      0,
    );
  });

  it("ret/RMDSM-15 [RET-10] one person: smoothing's 12% under a 22% Bracket Ceiling: 36,500", () => {
    expectConverted(
      single({ conversions: false, ceiling: 0.22, smoothingCeiling: 0.12 }),
      36_500,
      13_500,
    );
  });

  it("ret/RMDSM-16 [RET-10] one person: a 24% rate saved, smoothing follows the 12% Bracket Ceiling: 36,500", () => {
    expectConverted(
      single({ conversions: false, rate: 0.24, ceiling: 0.12 }),
      36_500,
      13_500,
    );
  });

  it("ret/RMDSM-17 [RET-10] one person: smoothing's own 22%: 50,000", () => {
    expectConverted(
      single({ conversions: false, ceiling: 0.12, smoothingCeiling: 0.22 }),
      50_000,
      0,
    );
  });
});

describe("answer key: conversions on, their own room is the floor", () => {
  it("ret/RMDSM-18 [RET-10] the 12% Bracket Ceiling, smoothing follows it: the own room, 83,000", () => {
    expectConverted(mfj({ conversions: true, ceiling: 0.12 }), 83_000, 37_000);
  });

  it("ret/RMDSM-19 [RET-10] a 22% rate over smoothing's own 12%: the own 22% room stays the floor, 193,600", () => {
    expectConverted(
      mfj({
        conversions: true,
        rate: 0.22,
        ceiling: 0.12,
        smoothingCeiling: 0.12,
      }),
      193_600,
      0,
    );
  });

  it("ret/RMDSM-20 [RET-10] a 12% rate, smoothing follows the 22% Bracket Ceiling: raised to the target, 120,000", () => {
    expectConverted(
      mfj({ conversions: true, rate: 0.12, ceiling: 0.22 }),
      120_000,
      0,
    );
  });

  it("ret/RMDSM-21 [RET-10] the 22% Bracket Ceiling over smoothing's own 12%: the own 22% room, 193,600", () => {
    expectConverted(
      mfj({ conversions: true, ceiling: 0.22, smoothingCeiling: 0.12 }),
      193_600,
      0,
    );
  });

  it("ret/RMDSM-22 [RET-10] a year's own 24% rate (2035 row) over smoothing's 12%: the own 24% room, 385,750", () => {
    expectConverted(
      mfj({
        conversions: true,
        ceiling: 0.12,
        smoothingCeiling: 0.12,
        overrides: [{ year: 2035, rothConversionTarget: 0.24 }],
      }),
      385_750,
      0,
    );
  });

  it("ret/RMDSM-23 [RET-10] smoothing off, a 22% rate: the own room, 193,600", () => {
    expectConverted(
      yearOf("MFJ", 50_000, undefined, {
        conversions: true,
        rate: 0.22,
        ceiling: 0.12,
      }),
      193_600,
    );
  });

  it("ret/RMDSM-24 [RET-10] one person: a 24% rate over smoothing's own 12%: the own 24% room, 187,875", () => {
    // Single 24% top 217,875 less the 30,000 drawn.
    expectConverted(
      single({
        conversions: true,
        rate: 0.24,
        ceiling: 0.12,
        smoothingCeiling: 0.12,
      }),
      187_875,
      0,
    );
  });
});
