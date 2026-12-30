/** Money that is someone's, placed on account parts: their own parts, else
 *  the joint parts (no owner), else the rest. */
import type { IndividualAccountInput } from "../../accounts/account-balances.types";
import { roundToCents, sumBy } from "../../../utils/math";
import { placeWhole } from "@/lib/pure/accounts/place-whole";

/** Whose money an amount is: person id → weight (each owner's RMD drawn,
 *  each person's Social Security). Empty: no owner is known. */
export type OwnerWeights = ReadonlyMap<number, number>;

/** Parts taking one amount together. */
type OwnerGroup = { parts: IndividualAccountInput[]; amount: number };

/** Each owner's share of `amount` by weight, in whole cents; none with no owner known. */
function ownerShares(owners: OwnerWeights, amount: number) {
  const people = [...owners].filter(([, weight]) => weight > 0);
  const total = sumBy(people, ([, weight]) => weight);
  const raw = people.map(([, weight]) => (amount * weight) / total);
  const shares = placeWhole(amount, raw);
  return people.map(([personId], i) => ({ personId, share: shares[i]! }));
}

/** Where each owner's share of `amount` lands in `target`: their own parts,
 *  else the joint parts, else all of `target`; shares landing together are
 *  one group. With no owner, all of `target` takes it. */
export function ownerGroups(
  target: IndividualAccountInput[],
  owners: OwnerWeights,
  amount: number,
): OwnerGroup[] {
  const shares = ownerShares(owners, amount);
  if (shares.length === 0) return [{ parts: target, amount }];
  const landing = (personId: number) => {
    const own = target.filter((ia) => ia.ownerPersonId === personId);
    if (own.length > 0) return { key: `own ${personId}`, parts: own };
    const joint = target.filter((ia) => ia.ownerPersonId === undefined);
    if (joint.length > 0) return { key: "joint", parts: joint };
    return { key: "all", parts: target };
  };
  const groups = new Map<string, OwnerGroup>();
  for (const { personId, share } of shares) {
    const { key, parts } = landing(personId);
    const group = groups.get(key);
    if (group) group.amount = roundToCents(group.amount + share);
    else groups.set(key, { parts, amount: share });
  }
  return [...groups.values()];
}
