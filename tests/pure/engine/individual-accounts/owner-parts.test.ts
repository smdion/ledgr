/**
 * Someone's money on account parts (owner-parts.ts): an owner's share lands
 * on or comes from their own parts first, then the joint parts (no owner),
 * then the rest.
 */
import { describe, expect, it } from "vitest";
import {
  debitByOwner,
  ownerGroups,
} from "@/lib/pure/engine/individual-accounts/owner-parts";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import { makeIndividualAccount } from "../../fixtures/engine-fixtures";

const keyOf = makeIndKey();
const part = (name: string, balance: number, owner: number | undefined) =>
  makeIndividualAccount({
    name,
    category: "brokerage",
    taxType: "afterTax",
    startingBalance: balance,
    ownerPersonId: owner,
  });

/** `parts` debited `amount` by `owners`; each part's balance after, by name. */
function debit(
  parts: ReturnType<typeof part>[],
  owners: Map<number, number>,
  amount: number,
) {
  const balances = new Map(parts.map((p) => [keyOf(p), p.startingBalance]));
  debitByOwner({ balances, keyOf }, parts, owners, amount);
  return Object.fromEntries(parts.map((p) => [p.name, balances.get(keyOf(p))]));
}

describe("debitByOwner", () => {
  const parts = [
    part("one", 1_000, 1),
    part("two", 300, 2),
    part("joint", 200, undefined),
  ];

  it("takes an owner's share from their own part", () => {
    expect(debit(parts, new Map([[2, 1]]), 100)).toEqual({
      one: 1_000,
      two: 200,
      joint: 200,
    });
  });

  it("past their own part, from the joint part, then the others by balance", () => {
    expect(debit(parts, new Map([[2, 1]]), 600)).toEqual({
      one: 900,
      two: 0,
      joint: 0,
    });
  });

  it("splits two owners' shares by weight", () => {
    expect(
      debit(
        parts,
        new Map([
          [1, 3],
          [2, 1],
        ]),
        400,
      ),
    ).toEqual({ one: 700, two: 200, joint: 200 });
  });

  it("with no owner known, takes it all by balance", () => {
    expect(debit(parts, new Map(), 150)).toEqual({
      one: 900,
      two: 270,
      joint: 180,
    });
  });
});

describe("ownerGroups", () => {
  it("lands a share with no own part on the joint parts", () => {
    const joint = part("joint", 0, undefined);
    const groups = ownerGroups(
      [part("one", 0, 1), joint],
      new Map([[2, 1]]),
      50,
    );
    expect(groups).toEqual([{ parts: [joint], amount: 50 }]);
  });
});
