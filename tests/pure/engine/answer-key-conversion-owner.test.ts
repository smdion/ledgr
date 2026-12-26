/**
 * Answer key: whose Retirement brokerage part pays a Roth conversion's tax
 * (docs/CALCULATIONS.md RET-11). A conversion is its owner's money, so its
 * tax is sold first from the converting owner's own Retirement brokerage
 * parts. What they can't pay comes from a joint part (no owner), then from
 * the other parts by balance. Two owners who both convert pay by their
 * share of the conversion. An ownerless IRA's conversion is the primary
 * person's (person 1 here).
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
import { readTaxData } from "../../helpers/tax-data";
import { performRothConversion } from "@/lib/pure/engine/roth-conversion";
import {
  taxSaleGains,
  traditionalByOwner,
} from "@/lib/pure/engine/individual-accounts/conversion";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import { openingTotals } from "@/lib/pure/accounts/opening-totals";
import { initRothBasisState } from "@/lib/pure/accounts/roth-basis-tracking";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type { WithholdingBracket } from "@/lib/pure/engine/tax-estimation";
import { makeIndividualAccount } from "../fixtures/engine-fixtures";
import { partsExclusion, settleConversion } from "../fixtures/conversion-parts";

const mfjTable = readTaxData().years["2026"]!.withholding.tables.MFJ!
  .standard as WithholdingBracket[];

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
function convert(accounts: IndividualAccountInput[]) {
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
  const parts = {
    accounts,
    balances,
    keyOf,
    basis,
    rothBasis,
    year: 2026,
    payers: traditionalByOwner({ accounts, balances, keyOf }, 1),
  };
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

describe("answer key: a Roth conversion's tax comes from the converting owner's brokerage part", () => {
  // Bo converts 83,000 from his IRA; the tax 9,820 comes from his own part
  // (20,000 → 10,180). Ann's larger part doesn't move: by balance it would
  // have paid 9,820 × 50/70 = 7,014.29.
  it("convert/W1 [RET-11] one spouse converts, and the tax comes from that spouse's own part", () => {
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
      { conversion: 83_000, tax: 9_820, ann: 50_000, bo: 10_180 },
    );
  });

  // Bo has no brokerage part: the joint part (30,000 → 20,180) pays it
  // before Ann's own part.
  it("convert/W2 [RET-11] with no own part, a joint part pays", () => {
    const t = convert([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Joint brokerage", 30_000, undefined),
    ]);
    cents(
      { ann: t.balance("Ann brokerage"), joint: t.balance("Joint brokerage") },
      { ann: 50_000, joint: 20_180 },
    );
  });

  // Bo's own part holds 4,000 and the joint part 5,000: both empty, and the
  // last 9,820 − 4,000 − 5,000 = 820 comes from Ann's part (50,000 →
  // 49,180).
  it("convert/W3 [RET-11] an own part too small to pay: the joint part, then the others", () => {
    const t = convert([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 4_000, 2),
      brokerage("Joint brokerage", 5_000, undefined),
    ]);
    cents(
      {
        ann: t.balance("Ann brokerage"),
        bo: t.balance("Bo brokerage"),
        joint: t.balance("Joint brokerage"),
      },
      { ann: 49_180, bo: 0, joint: 0 },
    );
  });

  // No part of Bo's and no joint part: Ann's two parts pay by balance,
  // 9,820 × 3/4 = 7,365 and × 1/4 = 2,455.
  it("convert/W4 [RET-11] with no own or joint part, the other parts pay by balance", () => {
    const t = convert([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 30_000, 1),
      brokerage("Ann second brokerage", 10_000, 1),
    ]);
    cents(
      {
        first: t.balance("Ann brokerage"),
        second: t.balance("Ann second brokerage"),
      },
      { first: 22_635, second: 7_545 },
    );
  });

  // Ann's IRA 300,000 and Bo's 100,000: the 83,000 comes 3/4 from Ann's
  // (62,250) and 1/4 from Bo's (20,750), so Ann pays 9,820 × 3/4 = 7,365
  // and Bo 2,455, each from their own 50,000 part. By balance each would
  // have paid 4,910.
  it("convert/W5 [RET-11] both spouses convert: each pays their share of the tax", () => {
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
      { annRoth: 62_250, boRoth: 20_750, ann: 42_635, bo: 47_545 },
    );
  });

  // An IRA with no owner is the primary person's (Ann's): her own part
  // pays (20,000 → 10,180), before the joint part and Bo's.
  it("convert/W6 [RET-11] an ownerless IRA's conversion is the primary person's", () => {
    const t = convert([
      ...ira("IRA", 500_000, undefined),
      brokerage("Ann brokerage", 20_000, 1),
      brokerage("Joint brokerage", 30_000, undefined),
      brokerage("Bo brokerage", 50_000, 2),
    ]);
    cents(
      {
        ann: t.balance("Ann brokerage"),
        joint: t.balance("Joint brokerage"),
        bo: t.balance("Bo brokerage"),
      },
      { ann: 10_180, joint: 30_000, bo: 50_000 },
    );
  });

  // Bo's part is 20,000 at a 5,000 basis (ratio 0.25); Ann's 50,000 at
  // full basis. Bo's 9,820 sale takes 9,820 × 0.25 = 2,455 of basis
  // (average cost, IRC 1012): his basis 5,000 → 2,545, and the sale's gain
  // is 9,820 − 2,455 = 7,365. At both parts' ratio (55,000 / 70,000) it
  // would read 2,104.29.
  it("convert/W7 [ENG-20] the sale's gain is the paying part's own: 7,365", () => {
    const accounts = [
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 20_000, 2, 5_000),
    ];
    expect(saleGainOf(accounts)(9_820)).toBeCloseTo(7_365, 2);
    const t = convert(accounts);
    cents(
      { bo: t.basis("Bo brokerage"), ann: t.basis("Ann brokerage") },
      { bo: 2_545, ann: 50_000 },
    );
  });

  // Bo's part is 5,000 at a 1,000 basis (ratio 0.2); the joint part 50,000
  // at a 60,000 basis (a loss, ratio 1.2). A 4,000 sale is all Bo's: gain
  // 4,000 − 800 = 3,200. A 9,820 sale empties Bo's part (basis out 1,000)
  // and takes 4,820 from the joint part (basis out 5,784): one sale, so the
  // loss nets, and the gain is 9,820 − 6,784 = 3,036. Past the owner's part
  // the gain can fall as the sale grows.
  it("convert/W8 [ENG-20] a joint part at a loss nets against the owner's gain", () => {
    const gainOf = saleGainOf([
      ...ira("Bo IRA", 500_000, 2),
      brokerage("Bo brokerage", 5_000, 2, 1_000),
      brokerage("Joint brokerage", 50_000, undefined, 60_000),
    ]);
    cents(
      { small: gainOf(4_000), large: gainOf(9_820) },
      { small: 3_200, large: 3_036 },
    );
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
  const payers = traditionalByOwner({ accounts, balances, keyOf }, 1);
  const parts = { accounts, balances, keyOf, basis };
  return taxSaleGains(parts, "brokerage", payers);
}
