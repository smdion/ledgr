/**
 * Answer key: which parts an IRMAA charge is taken back from (docs/CALCULATIONS.md
 * RET-06). A charge read from the year's own MAGI is paid from the year's
 * excess: first from this year's reinvested RMD money, then from Social
 * Security's part. The RMD money lands by its owner's rule: the owner's own
 * Retirement brokerage parts, else a joint part (no owner), else the other
 * parts by balance. A Roth conversion's tax is then sold the same way, by
 * whose conversion it is. Each part is counted on its own: what is left of
 * its RMD money is what it took less what the tax sale took from it, never
 * below $0. Money in a joint part is joint, so either spouse's tax uses it.
 * The take-back is the smaller of the total left and the charge, from each
 * part by what is left in it.
 *
 * Every figure is worked by hand. Ann is person 1 and Bo person 2. Each case
 * starts from the parts' opening balances, all at full basis. The RMD money,
 * the conversion's tax and Social Security past the need are given, not
 * priced.
 */
import { describe, it, vi } from "vitest";

vi.mock(
  "@/lib/pure/engine/projection-year-handlers/settle",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/lib/pure/engine/projection-year-handlers/settle")
    >()),
    // The stage's settled point refreshes views this test doesn't build.
    settle: () => {},
  }),
);

import { cents } from "../../fixtures/answer-key";
import { reinvestYearSurplus } from "@/lib/pure/engine/projection-year-handlers/tax-settlement";
import { reinvestRmdExcess } from "@/lib/pure/engine/balance-deduction";
import { payConversionTaxFromParts } from "@/lib/pure/engine/individual-accounts/conversion";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import { overflowTargetCategory } from "@/lib/config/account-types";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import { makeIndividualAccount } from "../fixtures/engine-fixtures";

/** A Retirement brokerage part (full basis); `owner` undefined is joint. */
const brokerage = (
  name: string,
  balance: number,
  owner: number | undefined,
  chosen = false,
) =>
  makeIndividualAccount({
    name,
    category: "brokerage",
    taxType: "afterTax",
    startingBalance: balance,
    parentCategory: "Retirement",
    ownerPersonId: owner,
    ...(chosen ? { rmdExcessTarget: true } : {}),
  });

type Year = {
  /** This year's RMD money past the need, and whose it is (by RMD drawn). */
  rmd: { amount: number; owners: [number, number][] };
  /** The conversion's tax and whose the conversion is (by Traditional money). */
  tax: { amount: number; payers: [number, number][] };
  /** Social Security past the need, and each person's benefit. */
  socialSecurity: { amount: number; byPerson: [number, number][] };
  /** The IRMAA charge paid from the year's excess. */
  charge: number;
};

/** The year over `accounts`: the RMD money reinvested, the conversion's tax
 *  sold, then the take-back stage. Returns its result and each part's
 *  balance and basis by name. */
function runYear(brokerages: IndividualAccountInput[], y: Year) {
  const keyOf = makeIndKey();
  // Each RMD owner's IRA, holding what their RMD drew (it weighs whose the money is).
  const iras = y.rmd.owners.map(([personId]) =>
    makeIndividualAccount({
      name: `IRA ${personId}`,
      category: "ira",
      startingBalance: 0,
      parentCategory: "Retirement",
      ownerPersonId: personId,
    }),
  );
  const accounts = [...brokerages, ...iras];
  const balances = new Map(accounts.map((a) => [keyOf(a), a.startingBalance]));
  const basis = new Map(accounts.map((a) => [keyOf(a), a.startingBalance]));
  const pins = new Map(iras.map((ira, i) => [keyOf(ira), y.rmd.owners[i]![1]]));
  // No need and no tax on the draw: the whole RMD is past the need.
  const drawn = {
    rmdAdded: y.rmd.amount,
    totalWithdrawal: y.rmd.amount,
    afterTaxNeed: 0,
    ssSurplus: 0,
    cost: { netCost: 0, taxCost: 0 },
    ownerRmd: { pins },
  };
  const ctx = { indAccounts: accounts, indKey: keyOf, primaryPersonId: 1 };
  const excess = reinvestRmdExcess("reinvest", drawn, ctx, {
    indBalance: balances,
    brokBasis: basis,
  });
  const parts = {
    accounts,
    balances,
    keyOf,
    basis,
    rothBasis: new Map(),
    year: 2026,
    payers: new Map(y.tax.payers),
  };
  payConversionTaxFromParts(parts, overflowTargetCategory(), y.tax.amount);
  const result = reinvestYearSurplus(
    ctx as never,
    { indBalance: balances, brokBasis: basis } as never,
    {
      ssIncomeByPerson: y.socialSecurity.byPerson.map(([personId, amount]) => ({
        personId,
        personName: `Person ${personId}`,
        amount,
      })),
    },
    { settle: { ...excess, socialSecurity: y.socialSecurity.amount } },
    { irmaaPayment: { paidFromExcess: y.charge } },
  );
  const named = (name: string) => keyOf(accounts.find((a) => a.name === name)!);
  return {
    result,
    balance: (name: string) => balances.get(named(name))!,
    basis: (name: string) => basis.get(named(name))!,
  };
}

const NO_TAX = { amount: 0, payers: [] };
const NO_SOCIAL_SECURITY = { amount: 0, byPerson: [] };

describe("answer key: an IRMAA charge is taken back from this year's RMD money, part by part", () => {
  // Ann's RMD reinvests 8,000 in her own part: 50,000 → 58,000. Bo
  // converts, and his 9,820 tax sells from his own part: 20,000 → 10,180.
  // That sale took nothing from Ann's part, so all 8,000 is left there.
  // The 5,000 charge comes back from Ann's part: 58,000 → 53,000, basis
  // the same. Social Security's 12,000 (Bo's benefit) is reinvested whole
  // in Bo's part: 10,180 → 22,180. 3,000 of the RMD money stays.
  it("irmaa/T1 [RET-06] spouse 2's conversion tax never uses spouse 1's RMD money in spouse 1's part", () => {
    const { result, balance, basis } = runYear(
      [
        brokerage("Ann brokerage", 50_000, 1),
        brokerage("Bo brokerage", 20_000, 2),
      ],
      {
        rmd: { amount: 8_000, owners: [[1, 100_000]] },
        tax: { amount: 9_820, payers: [[2, 2_000_000]] },
        socialSecurity: { amount: 12_000, byPerson: [[2, 30_000]] },
        charge: 5_000,
      },
    );
    cents(result.reinvested.rmd, 3_000);
    cents(result.rmdExcessAmount, 3_000);
    cents(result.reinvested.socialSecurity, 12_000);
    cents(balance("Ann brokerage"), 53_000);
    cents(basis("Ann brokerage"), 53_000);
    cents(balance("Bo brokerage"), 22_180);
  });

  // Both drew an RMD: 10,000 reinvested, Ann's 8,000 and Bo's 2,000 (by
  // RMD drawn, 80,000 and 20,000): Ann 50,000 → 58,000, Bo 20,000 →
  // 22,000. Both converted equal Traditional money, so each part sells
  // half the 6,000 tax: Ann 55,000, Bo 19,000. Left: Ann's part 8,000 −
  // 3,000 = 5,000; Bo's 2,000 − 3,000, so 0. The 4,500 charge is under
  // 5,000, so all of it comes from Ann's part: 55,000 → 50,500. Bo's
  // 10,000 of Social Security is reinvested whole: 19,000 → 29,000.
  it("irmaa/T2 [RET-06] both spouses convert: each part's sale uses only that part's RMD money", () => {
    const { result, balance } = runYear(
      [
        brokerage("Ann brokerage", 50_000, 1),
        brokerage("Bo brokerage", 20_000, 2),
      ],
      {
        rmd: {
          amount: 10_000,
          owners: [
            [1, 80_000],
            [2, 20_000],
          ],
        },
        tax: {
          amount: 6_000,
          payers: [
            [1, 500_000],
            [2, 500_000],
          ],
        },
        socialSecurity: { amount: 10_000, byPerson: [[2, 30_000]] },
        charge: 4_500,
      },
    );
    cents(result.reinvested.rmd, 5_500);
    cents(result.reinvested.socialSecurity, 10_000);
    cents(balance("Ann brokerage"), 50_500);
    cents(balance("Bo brokerage"), 29_000);
  });

  // Ann has no part of her own and there is no joint part, so her 6,000
  // lands on Bo's two parts by balance: 10,000 and 5,000 take 4,000 and
  // 2,000 (14,000 and 7,000). No conversion. The 3,000 charge comes back
  // from where the money landed, by what is left in each: 2,000 and
  // 1,000, so 12,000 and 6,000.
  it("irmaa/T3 [RET-06] the money comes back from the parts it landed in, by what is left in each", () => {
    const { result, balance, basis } = runYear(
      [
        brokerage("Bo brokerage", 10_000, 2),
        brokerage("Bo second brokerage", 5_000, 2),
      ],
      {
        rmd: { amount: 6_000, owners: [[1, 100_000]] },
        tax: NO_TAX,
        socialSecurity: NO_SOCIAL_SECURITY,
        charge: 3_000,
      },
    );
    cents(result.reinvested.rmd, 3_000);
    cents(balance("Bo brokerage"), 12_000);
    cents(balance("Bo second brokerage"), 6_000);
    cents(basis("Bo brokerage"), 12_000);
    cents(basis("Bo second brokerage"), 6_000);
  });

  // Joint is joint. Ann has no part of her own, so her 8,000 lands in the
  // joint part: 30,000 → 38,000. Bo's 9,820 tax sells his own 5,000 first,
  // then 4,820 from the joint part: 38,000 → 33,180. That sale used 4,820
  // of the joint part's 8,000, so 3,180 is left. The 5,000 charge takes
  // the 3,180 (joint part 30,000); the other 1,820 comes from Social
  // Security's 12,000, so 10,180 is reinvested in Bo's own part (0 →
  // 10,180). 8,000 − 3,180 = 4,820 of the RMD money stays.
  it("irmaa/T4 [RET-06] the other spouse's tax sold from a joint part uses the RMD money in it", () => {
    const { result, balance } = runYear(
      [
        brokerage("Joint brokerage", 30_000, undefined),
        brokerage("Bo brokerage", 5_000, 2),
      ],
      {
        rmd: { amount: 8_000, owners: [[1, 100_000]] },
        tax: { amount: 9_820, payers: [[2, 2_000_000]] },
        socialSecurity: { amount: 12_000, byPerson: [[2, 30_000]] },
        charge: 5_000,
      },
    );
    cents(result.reinvested.rmd, 4_820);
    cents(result.reinvested.socialSecurity, 10_180);
    cents(balance("Joint brokerage"), 30_000);
    cents(balance("Bo brokerage"), 10_180);
  });

  // Two sub-accounts of Ann's, the second chosen as the RMD account, so
  // her 8,000 lands only there: 20,000 → 28,000. She converts, and her
  // 4,000 tax sells from both her parts by balance, 60,000 and 28,000:
  // 2,727.27 and 1,272.73 (57,272.73 and 26,727.27). Only the chosen
  // part took RMD money, so 8,000 − 1,272.73 = 6,727.27 is left, all
  // there; the first part has none to give. The 7,000 charge takes the
  // 6,727.27: the chosen part 20,000. The first part stays at 57,272.73.
  // No Social Security covers the other 272.73.
  it("irmaa/T5 [RET-06] two sub-accounts of one owner: each counts only its own RMD money", () => {
    const { result, balance } = runYear(
      [
        brokerage("Ann brokerage", 60_000, 1),
        brokerage("Ann second brokerage", 20_000, 1, true),
      ],
      {
        rmd: { amount: 8_000, owners: [[1, 100_000]] },
        tax: { amount: 4_000, payers: [[1, 1_000_000]] },
        socialSecurity: NO_SOCIAL_SECURITY,
        charge: 7_000,
      },
    );
    cents(result.reinvested.rmd, 1_272.73);
    cents(balance("Ann second brokerage"), 20_000);
    cents(balance("Ann brokerage"), 57_272.73);
  });
});
