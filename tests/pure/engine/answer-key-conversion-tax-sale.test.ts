/**
 * Answer key: which Retirement brokerage parts pay a Roth conversion's tax
 * (docs/CALCULATIONS.md RET-11). The brokerage is the household's money, so
 * its parts pay by balance, whoever converts, as they do for spending.
 *
 * The year is ret/RET10-1's: MFJ 2026, the 12% target, 50,000 of
 * Traditional draws before it. The 12% band's gross top is 100,800 +
 * 32,200 = 133,000 (Rev. Proc. 2025-32 § 4.01, § 4.14(1)), so 83,000
 * converts. Its tax is ret/RET11-1's 9,820: taxable income 17,800 → 100,800,
 * tax 1,780 → 11,600 (IRC 408A(d)(3)(A)). A conversion takes each
 * Traditional part's share by balance. Ann is person 1, Bo person 2.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { shippedRateTable } from "../../helpers/tax-data";
import { performRothConversion } from "@/lib/pure/engine/roth-conversion";
import { taxSaleGains } from "@/lib/pure/engine/individual-accounts/conversion";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import { openingTotals } from "@/lib/pure/accounts/opening-totals";
import { initRothBasisState } from "@/lib/pure/accounts/roth-basis-tracking";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import { makeIndividualAccount } from "../fixtures/engine-fixtures";
import {
  ORDINARY_TAX_ONLY,
  partsExclusion,
  settleConversion,
} from "../fixtures/conversion-parts";

const mfjTable = shippedRateTable("MFJ");

type Owner = number | undefined;

/** A Retirement-parented Traditional IRA part and its $0 Roth part. */
function ira(
  name: string,
  balance: number,
  owner: Owner,
): IndividualAccountInput[] {
  const traditional = makeIndividualAccount({
    name,
    category: "ira",
    taxType: "preTax",
    startingBalance: balance,
    parentCategory: "Retirement",
    ownerPersonId: owner,
  });
  return [
    traditional,
    { ...traditional, taxType: "taxFree", startingBalance: 0 },
  ];
}

/** A Retirement brokerage part; full basis unless `basis` is given. */
function brokerage(
  name: string,
  balance: number,
  owner: Owner,
  basis = balance,
) {
  return makeIndividualAccount({
    name,
    category: "brokerage",
    taxType: "afterTax",
    startingBalance: balance,
    startingBasis: basis,
    parentCategory: "Retirement",
    ownerPersonId: owner,
  });
}

/** RET10-1's conversion over `accounts`, then each part's balance by name
 *  and each brokerage part's basis. */
function convert(
  accounts: IndividualAccountInput[],
  taxTerms = ORDINARY_TAX_ONLY,
) {
  const keyOf = makeIndKey();
  const balances = new Map(accounts.map((a) => [keyOf(a), a.startingBalance]));
  const basis = new Map(
    accounts
      .filter((a) => a.category === "brokerage")
      .map((a) => [keyOf(a), a.startingBasis ?? a.startingBalance]),
  );
  const rothBasis = new Map(
    accounts
      .filter((a) => a.taxType === "taxFree")
      .map((a) => [keyOf(a), initRothBasisState(null, 2026)]),
  );
  const parts = { accounts, balances, keyOf, basis, rothBasis, year: 2026 };
  const totals = openingTotals(accounts);
  const input = {
    enableRothConversions: true,
    taxBrackets: mfjTable,
    taxMultiplier: 1,
    standardDeduction: 32_200,
    rothConversionTarget: 0.12,
    rothBracketTarget: undefined,
    totalTraditionalWithdrawal: 50_000,
    socialSecurity: { gross: 0, taxable: 0 },
    wages: 0,
    brokerageGainsPortion: 0,
    rothTaxableGrowth: 0,
    filingStatus: "MFJ" as const,
    balances: totals.balances,
    accountBalance: totals.accountBalance,
    nonRetirement: partsExclusion(parts),
    parts,
    taxTerms,
  };
  const r = performRothConversion(input);
  settleConversion(input);
  const named = (name: string, taxType = "afterTax") =>
    keyOf(accounts.find((a) => a.name === name && a.taxType === taxType)!);
  return {
    r,
    balance: (name: string, taxType?: string) =>
      balances.get(named(name, taxType))!,
    basis: (name: string) => basis.get(named(name))!,
  };
}

describe("answer key: a Roth conversion's tax comes from the brokerage parts by balance", () => {
  // Bo converts 83,000 from his IRA. The tax 9,820 comes from both parts by
  // balance, 50,000 and 20,000: Ann's 9,820 × 5/7 = 7,014.29, Bo's 2,805.71.
  it("convert/W1 [RET-11] one spouse converts, and both spouses' parts pay by balance", () => {
    const t = convert([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 20_000, 2),
    ]);
    cents(
      {
        conversion: t.r.rothConversionAmount,
        tax: t.r.rothConversionTaxCost,
        ann: t.balance("Ann brokerage"),
        bo: t.balance("Bo brokerage"),
      },
      { conversion: 83_000, tax: 9_820, ann: 42_985.71, bo: 17_194.29 },
    );
  });

  // A joint part pays like any other: 50,000 and 30,000 pay 9,820 × 5/8 =
  // 6,137.50 and 3,682.50.
  it("convert/W2 [RET-11] a joint part pays its share by balance", () => {
    const t = convert([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Joint brokerage", 30_000, undefined),
    ]);
    cents(
      { ann: t.balance("Ann brokerage"), joint: t.balance("Joint brokerage") },
      { ann: 43_862.5, joint: 26_317.5 },
    );
  });

  // Ann's IRA 300,000 and Bo's 100,000: the 83,000 comes 3/4 from Ann's
  // (62,250) and 1/4 from Bo's (20,750). Their equal brokerage parts each
  // pay half the 9,820, whatever each converts.
  it("convert/W5 [RET-11] both spouses convert: the tax still comes by brokerage balance", () => {
    const t = convert([
      ...ira("Ann IRA", 300_000, 1),
      ...ira("Bo IRA", 100_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 50_000, 2),
    ]);
    cents(
      {
        annRoth: t.balance("Ann IRA", "taxFree"),
        boRoth: t.balance("Bo IRA", "taxFree"),
        ann: t.balance("Ann brokerage"),
        bo: t.balance("Bo brokerage"),
      },
      { annRoth: 62_250, boRoth: 20_750, ann: 45_090, bo: 45_090 },
    );
  });

  // Bo's part is 20,000 at a 5,000 basis (ratio 0.25); Ann's 50,000 at
  // full basis. Bo's 2,805.71 takes 701.43 of basis (average cost, IRC
  // 1012): 5,000 → 4,298.57. Ann's 7,014.29 is all basis: 42,985.71. The
  // gain is Bo's 2,805.71 − 701.43 = 2,104.28.
  it("convert/W7 [ENG-20] each part gives up basis at its own ratio: a gain of 2,104.28", () => {
    const accounts = [
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 20_000, 2, 5_000),
    ];
    expect(saleGainOf(accounts)(9_820)).toBeCloseTo(2_104.28, 1);
    const t = convert(accounts);
    cents(
      { bo: t.basis("Bo brokerage"), ann: t.basis("Ann brokerage") },
      { bo: 4_298.57, ann: 42_985.71 },
    );
  });

  // Bo's part is 5,000 at a 1,000 basis (a gain of 4,000); the joint part
  // 50,000 at a 52,000 basis (a loss of 2,000). One sale of both by
  // balance, so the loss nets: the gain is the sale × 2,000 / 55,000.
  // 5,500 sells for 200, and 9,820 for 357.09.
  it("convert/W8 [ENG-20] a joint part at a loss nets against another part's gain", () => {
    const gainOf = saleGainOf([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Bo brokerage", 5_000, 2, 1_000),
      brokerage("Joint brokerage", 50_000, undefined, 52_000),
    ]);
    cents(
      { small: gainOf(5_500), large: gainOf(9_820) },
      { small: 200, large: 357.09 },
      0.02,
    );
  });

  // The brokerage sells the tax and nothing more: what it held less the tax is what it holds, and
  // that is never below $0. A brokerage from empty to ample, from no gain to all gain at 15%.
  it("convert/W9 [RET-11] the money sold is the tax paid, and the brokerage never goes below $0", () => {
    for (const held of [0, 0.4, 1, 699.99, 4_300, 9_820, 11_000, 50_000]) {
      for (const gainShare of [0, 0.4, 0.9, 1]) {
        const accounts = [
          ...ira("Bo IRA", 500_000, 2),
          brokerage("Ann brokerage", held, 1, held * (1 - gainShare)),
        ];
        const t = convert(accounts, {
          gainsTaxAdded: (_conversion, _taxableSS, gains) => 0.15 * gains,
          saleGainsOf: saleGainOf(accounts),
        });
        const left = t.balance("Ann brokerage");
        const label = `${held} held, ${gainShare} of it gain`;
        expect(left, label).toBeGreaterThanOrEqual(0);
        expect(held - left, label).toBeCloseTo(t.r.rothConversionTaxCost, 2);
        // One dollar more wouldn't have fit: a short brokerage is nearly used up.
        if (t.r.fitsBeforeTax !== undefined)
          expect(left, label).toBeLessThan(0.15);
      }
    }
  });

  // An all-gain 50,000, every gain dollar taxed at 95 cents: a sale of X pays X × 0.05 of the
  // conversion's own tax, so 50,000 pays 2,500. That is 7,000 at 10% (700) and 15,000 at 12%
  // (1,800): 22,000 converts and the brokerage is spent. At a dollar or more, no sale pays any.
  it("convert/W10 [RET-11] the dearer the sale, the less converts, down to none", () => {
    const at = (rate: number) => {
      const accounts = [
        ...ira("Bo IRA", 500_000, 2),
        brokerage("Ann brokerage", 50_000, 1, 0),
      ];
      const t = convert(accounts, {
        gainsTaxAdded: (_conversion, _taxableSS, gains) => rate * gains,
        saleGainsOf: saleGainOf(accounts),
      });
      return {
        converted: t.r.rothConversionAmount,
        tax: t.r.rothConversionTaxCost,
        left: t.balance("Ann brokerage"),
      };
    };
    cents(at(0.95), { converted: 22_000, tax: 50_000, left: 0 });
    const none = { converted: 0, tax: 0, left: 50_000 };
    cents(at(1), none);
    cents(at(1.2), none);
  });
});

/** The gain of a conversion tax sale over `accounts` as they open. */
function saleGainOf(accounts: IndividualAccountInput[]) {
  const keyOf = makeIndKey();
  const balances = new Map(accounts.map((a) => [keyOf(a), a.startingBalance]));
  const basis = new Map(
    accounts
      .filter((a) => a.category === "brokerage")
      .map((a) => [keyOf(a), a.startingBasis!]),
  );
  return taxSaleGains({ accounts, balances, keyOf, basis }, "brokerage");
}
