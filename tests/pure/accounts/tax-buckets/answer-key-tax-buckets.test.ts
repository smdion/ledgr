/**
 * Answer key, RET-27: tax buckets today, from one portfolio snapshot.
 * Worked by hand, never read from `src/`. Invented household only.
 *
 * The rules, and where they come from:
 * - Retirement money is every account whose parent category is
 *   Retirement; Portfolio money is every account whose parent is
 *   Portfolio. A row with no parent is Retirement money (FIGURES § Savings,
 *   Emergency Fund: "Retirement accounts", "Portfolio money"; DESIGN
 *   § Accounts, parts and owners: the parent, not the type, decides; the unset
 *   parent: CALCULATIONS RET-27).
 * - A bucket is the balance of one tax type, by the type each row is
 *   booked under (FIGURES § Portfolio, "Balance by tax bucket"). A row
 *   whose tax type doesn't fit its account type counts as its account
 *   type's: after-tax money in a 401(k) counts as Traditional (CALCULATIONS
 *   RET-27, Gaps).
 * - A row of an account type this version doesn't know is left out, with
 *   a note naming it (CALCULATIONS RET-27, Gaps).
 * - A brokerage row's known basis is its active account's entered cost
 *   basis, shared by amount over the account's rows (CALCULATIONS RET-27).
 */
import { describe, it } from "vitest";
import { cents } from "../../../fixtures/answer-key";
import {
  computeTaxBucketBreakdown,
  type TaxBucketSnapshotAccount,
} from "@/lib/pure/accounts/tax-buckets/tax-buckets";
import { rowBasisOf } from "@/lib/pure/accounts/tax-buckets/row-basis";
let nextRowId = 0;

function row(o: Partial<TaxBucketSnapshotAccount>): TaxBucketSnapshotAccount {
  nextRowId += 1;
  return {
    portfolioAccountId: nextRowId,
    institution: "Northwind",
    taxType: "preTax",
    accountType: "401k",
    subType: null,
    label: null,
    parentCategory: "Retirement",
    amount: 0,
    ownerPersonId: 1,
    performanceAccountId: 1,
    displayName: null,
    accountLabel: null,
    ...o,
  };
}

// One person. Accounts (performance ids):
// 1 a 401(k): 100,000 Traditional, 40,000 Roth, 5,000 after-tax.
// 2 an HSA with no parent set: 10,000.
// 3 a Retirement brokerage in two rows, 30,000 and 10,000; cost basis
//   24,000 → 24,000 × 30/40 = 18,000 and 24,000 × 10/40 = 6,000.
// 4 a Portfolio brokerage: 20,000, cost basis 15,000.
// 5 a row of a type this version doesn't know: 7,000, left out.
//
// Pre-tax 100,000 + 5,000 = 105,000. Roth 40,000. HSA 10,000.
// After-tax 30,000 + 10,000 + 20,000 = 60,000; basis 24,000 + 15,000
// = 39,000. Total 105,000 + 40,000 + 10,000 + 60,000 = 215,000.
// Retirement money: the same less the Portfolio brokerage, so after-tax
// 40,000 with basis 24,000. Portfolio money: after-tax 20,000, basis 15,000.
const accounts = [
  row({ amount: 100_000 }),
  row({ taxType: "taxFree", amount: 40_000 }),
  row({ taxType: "afterTax", amount: 5_000 }),
  row({
    accountType: "hsa",
    taxType: "hsa",
    parentCategory: null,
    amount: 10_000,
    performanceAccountId: 2,
  }),
  row({
    accountType: "brokerage",
    taxType: "afterTax",
    amount: 30_000,
    performanceAccountId: 3,
  }),
  row({
    accountType: "brokerage",
    taxType: "afterTax",
    amount: 10_000,
    performanceAccountId: 3,
  }),
  row({
    accountType: "brokerage",
    taxType: "afterTax",
    parentCategory: "Portfolio",
    amount: 20_000,
    performanceAccountId: 4,
  }),
  row({
    accountType: "crypto" as TaxBucketSnapshotAccount["accountType"],
    taxType: "afterTax",
    amount: 7_000,
    performanceAccountId: 5,
  }),
];
const perfAccounts = [
  { id: 1, isActive: true, accountType: "401k", costBasis: null },
  { id: 2, isActive: true, accountType: "hsa", costBasis: null },
  { id: 3, isActive: true, accountType: "brokerage", costBasis: "24000" },
  { id: 4, isActive: true, accountType: "brokerage", costBasis: "15000" },
];

const breakdown = () =>
  computeTaxBucketBreakdown({ accounts }, [{ id: 1, name: "A" }], perfAccounts);

describe("answer key: tax buckets today (RET-27)", () => {
  it("accounts/RET27-buckets [RET-27] each row in its booked bucket; an unknown type left out: 215,000", () => {
    const b = breakdown();
    cents(
      { ...b.portfolioByTaxType, total: b.portfolioTotal },
      {
        preTax: 105_000,
        taxFree: 40_000,
        hsa: 10_000,
        afterTax: 60_000,
        afterTaxBasis: 39_000,
        total: 215_000,
      },
    );
  });

  it("accounts/RET27-parents [RET-27] Retirement and Portfolio money apart; no parent is Retirement", () => {
    const { Retirement: ret, Portfolio: port } =
      breakdown().portfolioByTaxTypeByParentCat;
    cents(
      {
        preTax: ret?.preTax ?? NaN,
        taxFree: ret?.taxFree ?? NaN,
        hsa: ret?.hsa ?? NaN,
        afterTax: ret?.afterTax ?? NaN,
        basis: ret?.afterTaxBasis ?? NaN,
      },
      {
        preTax: 105_000,
        taxFree: 40_000,
        hsa: 10_000,
        afterTax: 40_000,
        basis: 24_000,
      },
    );
    cents(
      {
        preTax: port?.preTax ?? NaN,
        afterTax: port?.afterTax ?? NaN,
        basis: port?.afterTaxBasis ?? NaN,
      },
      { preTax: 0, afterTax: 20_000, basis: 15_000 },
    );
  });

  it("accounts/RET27-basis [RET-27] one account's basis shared by amount over its rows: 18,000 and 6,000", () => {
    const [first, second] = [accounts[4]!, accounts[5]!].map((r) => ({
      row: r,
      category: "brokerage" as const,
    }));
    const basisOf = rowBasisOf([first!, second!], perfAccounts);
    cents(
      { first: basisOf(first!) ?? NaN, second: basisOf(second!) ?? NaN },
      { first: 18_000, second: 6_000 },
    );
    const entry = breakdown().accountBreakdownByCategory.brokerage?.find(
      (e) => e.performanceAccountIds?.[0] === 3,
    );
    cents(
      { amount: entry?.amount ?? NaN, basis: entry?.costBasis ?? NaN },
      { amount: 40_000, basis: 24_000 },
    );
  });
});
