/**
 * Answer key: whose Retirement brokerage part takes reinvested RMD money
 * and Social Security past the need (docs/CALCULATIONS.md RET-06). Money
 * reinvested from an RMD is its owner's money: it goes to the RMD owner's
 * own Retirement brokerage part. With none, it goes to a joint part (no
 * owner), then to the other parts by balance. Two owners who both take an
 * RMD each get their share of the excess, by what each RMD drew. Social
 * Security past the need goes the same way, by each person's benefit. A
 * chosen RMD account limits the parts to its own.
 *
 * Every figure is worked by hand. The household: Ann (person 1) and Bo
 * (person 2), married filing jointly, one engine year (2026, the fixture's
 * first), flat returns, no spending, no QCD, and no Social Security except
 * in excess/O5. The
 * fixture prices Traditional money at a flat 20% (`traditionalFallbackRate`;
 * it ships no ordinary brackets). The RMD is the prior December 31 balance
 * ÷ the Uniform Lifetime divisor (Pub 590-B (2025) Table III): 78 → 22.0,
 * 80 → 20.2. The spouses are under 10 years apart, so Table II never
 * applies. With no need, the excess is the RMD less its tax:
 * min(RMD added, draw − need − tax). MAGI stays under the 2026 joint IRMAA
 * threshold, so no surcharge is taken from it.
 */
import { describe, it } from "vitest";
import { cents, runOneYear } from "../../fixtures/answer-key";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";

const ANN = { personId: 1, name: "Ann" };
const BO = { personId: 2, name: "Bo" };
/** Ann 74 and Bo 78 in 2026. */
const ANN_74 = { ann: 1952, bo: 1948 };

/** A Retirement brokerage part with full basis; `owner` undefined is joint. */
const brokerage = (
  name: string,
  balance: number,
  owner: number | undefined,
) => ({
  ...acct(name, "brokerage", balance, owner, "afterTax"),
  parentCategory: "Retirement" as const,
});

/** Year 2026 for Ann and Bo born in the given years, with `accounts` and
 *  each person's yearly Social Security (`benefits`, by person id). */
function year2026(
  births: { ann: number; bo: number },
  accounts: IndividualAccountInput[],
  benefits: Record<number, number> = {},
): EngineDecumulationYear {
  const people = [
    { ...ANN, birthYear: births.ann },
    { ...BO, birthYear: births.bo },
  ];
  const input = household(
    accounts,
    {
      birthYear: births.ann,
      currentAge: 2026 - births.ann,
      socialSecurityEntries: people.map((p) => ({
        personId: p.personId,
        personName: p.name,
        birthYear: p.birthYear,
        startAge: 70,
        annualAmount: benefits[p.personId] ?? 0,
      })),
      perPersonBirthYears: people.map((p) => p.birthYear),
      people: people.map((p) => ({
        personId: p.personId,
        birthYear: p.birthYear,
        birthMonth: 1,
        medicarePartD: true,
      })),
      filingStatus: "MFJ",
      annualExpenses: 0,
      decumulationAnnualExpenses: 0,
    },
    { rmdExcessHandling: "reinvest" },
  );
  const row = runOneYear(input, 2026);
  if (row.phase !== "decumulation") throw new Error("2026 is not retired");
  return row;
}

const balanceOf = (row: EngineDecumulationYear, name: string) =>
  row.individualAccountBalances.find((a) => a.name === name)!.balance;

describe("answer key: reinvested RMD money goes to its owner's brokerage part", () => {
  // Bo is 78 in 2026: 2,200,000 ÷ 22.0 = 100,000. Tax 20% = 20,000, so
  // 80,000 is reinvested. Ann (74) holds no Traditional money, so she owes
  // no RMD. Bo's own part, at $0, takes all 80,000; Ann's 50,000 part
  // doesn't move.
  it("excess/O1 [RET-06] owner 2's RMD excess lands in owner 2's own part, not owner 1's larger one", () => {
    const row = year2026(ANN_74, [
      acct("Bo IRA", "ira", 2_200_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 0, 2),
    ]);
    cents(row.rmdAmount, 100_000);
    cents(row.reinvested.rmd, 80_000);
    cents(balanceOf(row, "Bo brokerage"), 80_000);
    cents(balanceOf(row, "Ann brokerage"), 50_000);
  });

  // The same RMD with no part of Bo's: the joint part (no owner) takes the
  // 80,000 before Ann's own part.
  it("excess/O2 [RET-06] with no own part, a joint part takes it", () => {
    const row = year2026(ANN_74, [
      acct("Bo IRA", "ira", 2_200_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Joint brokerage", 0, undefined),
    ]);
    cents(row.reinvested.rmd, 80_000);
    cents(balanceOf(row, "Joint brokerage"), 80_000);
    cents(balanceOf(row, "Ann brokerage"), 50_000);
  });

  // No part of Bo's and no joint part: the other parts take it by balance.
  // Ann's 50,000 and 25,000 parts: 80,000 × 2/3 = 53,333.33 and × 1/3 =
  // 26,666.67, which sum to 80,000.
  it("excess/O3 [RET-06] with no own or joint part, the other parts take it by balance", () => {
    const row = year2026(ANN_74, [
      acct("Bo IRA", "ira", 2_200_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Ann second brokerage", 25_000, 1),
    ]);
    cents(row.reinvested.rmd, 80_000);
    cents(
      balanceOf(row, "Ann brokerage") + balanceOf(row, "Ann second brokerage"),
      155_000,
    );
    cents(balanceOf(row, "Ann brokerage"), 103_333.33);
    cents(balanceOf(row, "Ann second brokerage"), 51_666.67);
  });

  // Both owe: Ann 80, 2,020,000 ÷ 20.2 = 100,000; Bo 78, 2,200,000 ÷ 22.0
  // = 100,000. Tax 20% of 200,000 = 40,000, so 160,000 is reinvested,
  // 80,000 from each RMD (each drew half). Ann's part 50,000 → 130,000;
  // Bo's 0 → 80,000.
  it("excess/O4 [RET-06] two owners' RMDs each reinvest their share in their own part", () => {
    const row = year2026({ ann: 1946, bo: 1948 }, [
      acct("Ann IRA", "ira", 2_020_000, 1),
      acct("Bo IRA", "ira", 2_200_000, 2),
      brokerage("Ann brokerage", 50_000, 1),
      brokerage("Bo brokerage", 0, 2),
    ]);
    cents(row.rmdAmount, 200_000);
    cents(row.reinvested.rmd, 160_000);
    cents(balanceOf(row, "Ann brokerage"), 130_000);
    cents(balanceOf(row, "Bo brokerage"), 80_000);
  });

  // No RMD. Bo's benefit is 30,000 a year; 2026 is the plan's year 0, paid
  // 10/12 of it (the fixture is as of March 7): 25,000. Provisional income
  // 0.5 × 25,000 = 12,500 is under the 32,000 joint base (IRC 86(c)(2)),
  // so none is taxable and the tax is 0. With no spending, all 25,000 is
  // past the need: it lands in Bo's $0 part, not Ann's 50,000 part.
  it("excess/O5 [RET-06] Social Security past the need lands in its owner's own part", () => {
    const row = year2026(
      ANN_74,
      [brokerage("Ann brokerage", 50_000, 1), brokerage("Bo brokerage", 0, 2)],
      { [BO.personId]: 30_000 },
    );
    cents(row.ssIncome, 25_000);
    cents(row.reinvested.socialSecurity, 25_000);
    cents(balanceOf(row, "Bo brokerage"), 25_000);
    cents(balanceOf(row, "Ann brokerage"), 50_000);
  });

  // O1 with Ann's part chosen as the RMD account: the household's choice
  // wins, so Bo's 80,000 goes to it (50,000 → 130,000) and Bo's part stays
  // at $0.
  it("excess/O6 [RET-06] a chosen RMD account takes the money, whoever owns it", () => {
    const row = year2026(ANN_74, [
      acct("Bo IRA", "ira", 2_200_000, 2),
      { ...brokerage("Ann brokerage", 50_000, 1), rmdExcessTarget: true },
      brokerage("Bo brokerage", 0, 2),
    ]);
    cents(row.reinvested.rmd, 80_000);
    cents(balanceOf(row, "Ann brokerage"), 130_000);
    cents(balanceOf(row, "Bo brokerage"), 0);
  });

  // An IRA with no owner is the primary person's (Ann, person 1, 78 in
  // 2026): 2,200,000 ÷ 22.0 = 100,000, tax 20,000, so 80,000 is reinvested.
  // Ann's own $0 part takes it all, before the joint part and Bo's.
  it("excess/O7 [RET-06] an ownerless IRA's RMD excess lands in the primary person's own part", () => {
    const row = year2026({ ann: 1948, bo: 1952 }, [
      acct("IRA", "ira", 2_200_000, undefined),
      brokerage("Ann brokerage", 0, 1),
      brokerage("Joint brokerage", 50_000, undefined),
      brokerage("Bo brokerage", 50_000, 2),
    ]);
    cents(row.rmdAmount, 100_000);
    cents(row.reinvested.rmd, 80_000);
    cents(balanceOf(row, "Ann brokerage"), 80_000);
    cents(balanceOf(row, "Joint brokerage"), 50_000);
    cents(balanceOf(row, "Bo brokerage"), 50_000);
  });
});
