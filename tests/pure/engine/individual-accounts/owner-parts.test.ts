/**
 * Someone's money on account parts (owner-parts.ts): an owner's share lands
 * on their own parts, else the joint parts (no owner), else the rest.
 */
import { describe, expect, it } from "vitest";
import { ownerGroups } from "@/lib/pure/engine/individual-accounts/owner-parts";
import { makeIndividualAccount } from "../../fixtures/engine-fixtures";

const part = (name: string, owner: number | undefined) =>
  makeIndividualAccount({
    name,
    category: "brokerage",
    taxType: "afterTax",
    startingBalance: 0,
    ownerPersonId: owner,
  });

describe("ownerGroups", () => {
  const one = part("one", 1);
  const two = part("two", 2);
  const joint = part("joint", undefined);

  it("lands each owner's share on their own part, by weight", () => {
    const owners = new Map([
      [1, 3],
      [2, 1],
    ]);
    expect(ownerGroups([one, two, joint], owners, 400)).toEqual([
      { parts: [one], amount: 300 },
      { parts: [two], amount: 100 },
    ]);
  });

  it("lands a share with no own part on the joint parts", () => {
    const groups = ownerGroups([one, joint], new Map([[2, 1]]), 50);
    expect(groups).toEqual([{ parts: [joint], amount: 50 }]);
  });

  it("with no own or joint part, or no owner known, lands on every part", () => {
    const every = [{ parts: [one], amount: 50 }];
    expect(ownerGroups([one], new Map([[2, 1]]), 50)).toEqual(every);
    expect(ownerGroups([one], new Map(), 50)).toEqual(every);
  });
});
