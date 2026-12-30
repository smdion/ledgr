/**
 * Answer key: which parts an IRMAA charge is taken back from (docs/CALCULATIONS.md
 * RET-06). A charge read from the year's own MAGI is paid from the year's
 * excess: first from this year's reinvested RMD money, then from Social
 * Security's part. The RMD money lands by its owner's rule: the owner's own
 * Retirement brokerage parts, else a joint part (no owner), else the other
 * parts by balance. A Roth conversion's tax is then sold from every
 * Retirement brokerage part by balance. Each part is counted on its own:
 * what is left of its RMD money is what it took less what the tax sale took
 * from it, never below $0. The take-back is the smaller of the total left
 * and the charge, from each part by what is left in it.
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
  /** The conversion's tax. */
  tax: number;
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
  };
  payConversionTaxFromParts(parts, overflowTargetCategory(), y.tax);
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

const NO_SOCIAL_SECURITY = { amount: 0, byPerson: [] };

describe("answer key: an IRMAA charge is taken back from this year's RMD money, part by part", () => {
  // Ann's RMD reinvests 8,000 in her own part: 50,000 → 58,000. A
  // conversion's 7,800 tax sells a tenth of each part, 58,000 and 20,000:
  // 5,800 (52,200) and 2,000 (18,000). Ann's part has 8,000 − 5,800 =
  // 2,200 of the RMD money left. The 5,000 charge takes it back: 52,200 →
  // 50,000, basis the same. The other 2,800 comes from Social Security's
  // 12,000 (Bo's benefit), so 9,200 is reinvested in Bo's part: 18,000 →
  // 27,200. 8,000 − 2,200 = 5,800 of the RMD money stays.
  it("irmaa/T1 [RET-06] the tax sale uses the RMD money in the part it sells from", () => {
    const { result, balance, basis } = runYear(
      [
        brokerage("Ann brokerage", 50_000, 1),
        brokerage("Bo brokerage", 20_000, 2),
      ],
      {
        rmd: { amount: 8_000, owners: [[1, 100_000]] },
        tax: 7_800,
        socialSecurity: { amount: 12_000, byPerson: [[2, 30_000]] },
        charge: 5_000,
      },
    );
    cents(result.reinvested.rmd, 5_800);
    cents(result.rmdExcessAmount, 5_800);
    cents(result.reinvested.socialSecurity, 9_200);
    cents(balance("Ann brokerage"), 50_000);
    cents(basis("Ann brokerage"), 50_000);
    cents(balance("Bo brokerage"), 27_200);
  });

  // Both drew an RMD: 10,000 reinvested, Ann's 8,000 and Bo's 2,000 (by
  // RMD drawn, 80,000 and 20,000): Ann 50,000 → 58,000, Bo 20,000 →
  // 22,000. The 8,000 tax sells a tenth of each: Ann 52,200, Bo 19,800.
  // Left: Ann's part 8,000 − 5,800 = 2,200; Bo's 2,000 − 2,200, so 0. The
  // 4,500 charge takes Ann's 2,200 (52,200 → 50,000) and 2,300 of Bo's
  // 10,000 of Social Security, so 7,700 is reinvested: 19,800 → 27,500.
  it("irmaa/T2 [RET-06] each part's sale uses only that part's RMD money", () => {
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
        tax: 8_000,
        socialSecurity: { amount: 10_000, byPerson: [[2, 30_000]] },
        charge: 4_500,
      },
    );
    cents(result.reinvested.rmd, 7_800);
    cents(result.reinvested.socialSecurity, 7_700);
    cents(balance("Ann brokerage"), 50_000);
    cents(balance("Bo brokerage"), 27_500);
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
        tax: 0,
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

  // Ann has no part of her own, so her 8,000 lands in the joint part:
  // 30,000 → 38,000. The 8,600 tax sells a fifth of each part: the joint
  // one 7,600 (30,400), Bo's 1,000 (4,000). That leaves 400 of the RMD
  // money in the joint part. The 5,000 charge takes it (30,000); the other
  // 4,600 comes from Social Security's 12,000, so 7,400 is reinvested in
  // Bo's own part: 4,000 → 11,400. 8,000 − 400 = 7,600 of the RMD money
  // stays.
  it("irmaa/T4 [RET-06] a tax sale from a joint part uses the RMD money in it", () => {
    const { result, balance } = runYear(
      [
        brokerage("Joint brokerage", 30_000, undefined),
        brokerage("Bo brokerage", 5_000, 2),
      ],
      {
        rmd: { amount: 8_000, owners: [[1, 100_000]] },
        tax: 8_600,
        socialSecurity: { amount: 12_000, byPerson: [[2, 30_000]] },
        charge: 5_000,
      },
    );
    cents(result.reinvested.rmd, 7_600);
    cents(result.reinvested.socialSecurity, 7_400);
    cents(balance("Joint brokerage"), 30_000);
    cents(balance("Bo brokerage"), 11_400);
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
        tax: 4_000,
        socialSecurity: NO_SOCIAL_SECURITY,
        charge: 7_000,
      },
    );
    cents(result.reinvested.rmd, 1_272.73);
    cents(balance("Ann second brokerage"), 20_000);
    cents(balance("Ann brokerage"), 57_272.73);
  });
});
