/**
 * How much a year can convert: the target's top less the year's income, from Rev. Proc. 2025-32's
 * 2026 bands. Filing jointly, the 12% band tops at $100,800 of taxable income and the 22% band at
 * $211,400; with the $32,200 standard deduction that is $133,000 and $243,600 of gross income.
 * Single, the 12% band tops at $50,400, and $66,500 with the $16,100 deduction.
 */
import { describe, expect, it } from "vitest";
import {
  conversionRoomFor,
  conversionRoutingInputs,
} from "@/lib/pure/engine/conversion-room";
import { conversionIncome } from "@/lib/pure/engine/conversion-income";
import type { WithholdingBracket } from "@/lib/pure/engine/tax-estimation";
import { accountBalancesFromTaxBuckets } from "../fixtures/tax-bucket-split";
import { conversionParts, partsExclusion } from "../fixtures/conversion-parts";
import { readTaxData } from "../../helpers/tax-data";

const { tables } = readTaxData().years["2026"]!.withholding;
const FILING = {
  MFJ: { table: tables.MFJ!.standard, standardDeduction: 32_200 },
  Single: { table: tables.Single!.standard, standardDeduction: 16_100 },
};

/** The room of a year with `drawn` of Traditional withdrawals and no benefits. */
const room = (
  filing: keyof typeof FILING,
  drawn: number,
  configTarget: number | undefined,
  rothBracketTarget: number | undefined,
) =>
  conversionRoomFor({
    configTarget,
    rothBracketTarget,
    yearTaxableIncome: drawn,
    income: conversionIncome({
      totalTraditionalWithdrawal: drawn,
      rothTaxableGrowth: 0,
      brokerageGainsPortion: 0,
      socialSecurity: { gross: 0, taxable: 0 },
      wages: 0,
      filingStatus: filing,
    }),
    saleGainsAt: undefined,
    taxBrackets: FILING[filing].table as WithholdingBracket[],
    standardDeduction: FILING[filing].standardDeduction,
  });

describe("a conversion's room", () => {
  it("is the target band's top less the year's income", () => {
    expect(room("MFJ", 50_000, 0.12, undefined)).toBe(83_000);
    expect(room("MFJ", 50_000, 0.22, undefined)).toBe(193_600);
    expect(room("Single", 30_000, 0.12, undefined)).toBe(36_500);
  });

  it("follows the Bracket Ceiling when no conversion rate is set, and the rate when one is", () => {
    expect(room("MFJ", 50_000, undefined, 0.22)).toBe(193_600);
    expect(room("MFJ", 50_000, 0.12, 0.22)).toBe(83_000);
  });

  it("is nothing once income is past the top, and unknown with no target", () => {
    expect(room("Single", 70_000, 0.12, undefined)).toBe(0);
    expect(room("Single", 30_000, undefined, undefined)).toBeNull();
  });
});

describe("what routing sets aside for a conversion", () => {
  const balances = {
    preTax: 500_000,
    taxFree: 0,
    hsa: 0,
    afterTax: 100_000,
    afterTaxBasis: 100_000,
  };
  const accountBalance = accountBalancesFromTaxBuckets(balances);
  const inputs = (
    year: Parameters<typeof conversionRoutingInputs>[0],
    plan: Parameters<typeof conversionRoutingInputs>[1],
  ) =>
    conversionRoutingInputs(year, plan, [
      balances,
      accountBalance,
      partsExclusion(conversionParts(balances, accountBalance)),
    ]);

  it("reads the year's rate, then the plan's, then the Bracket Ceiling", () => {
    const plan = { enableRothConversions: true, rothBracketTarget: 0.22 };
    expect(inputs({}, plan)).toEqual({
      conversionTarget: 0.22,
      conversionsEnabled: true,
      conversionSource: 500_000,
    });
    const withRate = { ...plan, rothConversionTarget: 0.12 };
    expect(inputs({}, withRate).conversionTarget).toBe(0.12);
    expect(
      inputs({ rothConversionTarget: 0.24 }, withRate).conversionTarget,
    ).toBe(0.24);
  });

  it("a rate of 0 turns the year's conversions off; a ceiling of 0 doesn't", () => {
    const plan = { enableRothConversions: true, rothBracketTarget: 0 };
    expect(inputs({}, plan).conversionsEnabled).toBe(true);
    expect(inputs({ rothConversionTarget: 0 }, plan).conversionsEnabled).toBe(
      false,
    );
  });
});
