/**
 * A debit taken from account parts by balance (debit-by-balance.ts): the
 * parts give exactly the amount, and cents their rounded-up shares
 * overshoot come back only to parts that gave, so a $0 part takes none.
 * Its caller here: a Roth conversion's Traditional parts.
 */
import { describe, expect, it } from "vitest";
import type { AccountCategory } from "@/lib/config/account-types";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import { debitByBalance } from "@/lib/pure/engine/individual-accounts/debit-by-balance";
import { debitConvertedParts } from "@/lib/pure/engine/individual-accounts/conversion";
import { initRothBasisState } from "@/lib/pure/accounts/roth-basis-tracking";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import { makeIndividualAccount } from "../../fixtures/engine-fixtures";

const indKey = makeIndKey();
const cents = (x: number) => Math.round(x * 100);

/** Traditional IRA parts at these balances, each with its Roth part at $0. */
function iraParts(balances: number[]) {
  const accounts = balances.flatMap((startingBalance, i) =>
    (["preTax", "taxFree"] as const).map((taxType) =>
      makeIndividualAccount({
        name: `IRA ${i + 1}`,
        category: "ira",
        taxType,
        startingBalance: taxType === "preTax" ? startingBalance : 0,
      }),
    ),
  );
  const balanceMap = new Map(
    accounts.map((ia) => [indKey(ia), ia.startingBalance]),
  );
  const traditional = accounts.filter((ia) => ia.taxType === "preTax");
  const roth = accounts.filter((ia) => ia.taxType === "taxFree");
  const sum = (parts: IndividualAccountInput[]) =>
    parts.reduce((s, ia) => s + balanceMap.get(indKey(ia))!, 0);
  return { accounts, balanceMap, traditional, roth, sum };
}

describe("debitByBalance", () => {
  it.each([
    { label: "two equal parts", balances: [1000, 1000], gave: [50, 50.01] },
    {
      label: "a $0 part first",
      balances: [0, 1000, 1000],
      gave: [0, 50, 50.01],
    },
  ])(
    "$label give exactly the amount when their rounded shares overshoot",
    ({ balances, gave }) => {
      const { balanceMap, traditional, sum } = iraParts(balances);
      debitByBalance(
        { balances: balanceMap, keyOf: indKey },
        traditional,
        100.01,
      );
      expect(cents(sum(traditional))).toBe(cents(2000 - 100.01));
      expect(
        traditional.map((ia, i) =>
          Number((balances[i]! - balanceMap.get(indKey(ia))!).toFixed(2)),
        ),
      ).toEqual(gave);
    },
  );

  it("takes nothing for an amount of $0 or less", () => {
    const { balanceMap, traditional } = iraParts([100, 0]);
    const debit = (amount: number) =>
      debitByBalance(
        { balances: balanceMap, keyOf: indKey },
        traditional,
        amount,
      );
    debit(0);
    debit(-5);
    expect([...balanceMap.values()]).toEqual([100, 0, 0, 0]);
  });

  it("throws on a positive amount from parts holding nothing", () => {
    const { balanceMap, traditional } = iraParts([0, 0]);
    expect(() =>
      debitByBalance(
        { balances: balanceMap, keyOf: indKey },
        traditional,
        0.01,
      ),
    ).toThrow("from parts holding nothing");
  });

  // $100 in thirds is 99.99: the cent left comes from the first part with
  // money, never the $0 part, where it would be lost.
  it("a $0 part first leaves the cents short to the next part with money", () => {
    const balances = [0, 1000, 1000, 1000];
    const { balanceMap, traditional, sum } = iraParts(balances);
    debitByBalance({ balances: balanceMap, keyOf: indKey }, traditional, 100);
    expect(cents(sum(traditional))).toBe(cents(3000 - 100));
    expect(
      traditional.map((ia, i) =>
        Number((balances[i]! - balanceMap.get(indKey(ia))!).toFixed(2)),
      ),
    ).toEqual([0, 33.34, 33.33, 33.33]);
  });

  it.each([
    { balances: [0, 1000, 1000], amount: 100.01 },
    { balances: [0, 1000, 1000, 1000], amount: 100 },
  ])(
    "a conversion's Roth parts take what their Traditional parts gave ($amount)",
    ({ balances, amount }) => {
      const { accounts, balanceMap, traditional, roth, sum } =
        iraParts(balances);
      const held = balances.reduce((s, b) => s + b, 0);
      debitConvertedParts(
        {
          accounts,
          balances: balanceMap,
          keyOf: indKey,
          basis: new Map(),
          rothBasis: new Map(
            roth.map((ia) => [indKey(ia), initRothBasisState(null, 2026)]),
          ),
          payers: new Map(),
        },
        new Map<AccountCategory, number>([["ira", amount]]),
      );
      expect(cents(sum(traditional))).toBe(cents(held - amount));
      expect(cents(sum(roth))).toBe(cents(amount));
      expect(balanceMap.get(indKey(roth[0]!))).toBe(0);
    },
  );
});
