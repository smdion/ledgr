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
import { readTaxData } from "../../helpers/tax-data";
import { performRothConversion } from "@/lib/pure/engine/roth-conversion";
import { taxSaleGains } from "@/lib/pure/engine/individual-accounts/conversion";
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
