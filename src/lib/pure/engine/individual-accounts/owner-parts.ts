/** Money that is someone's, placed on or taken from account parts: their own
 *  parts first, then the joint parts (no owner), then the rest. */
import type { IndividualAccountInput } from "../../accounts/account-balances.types";
import type { IndKeyFn } from "@/lib/pure/accounts/account-part";
import { roundToCents, sumBy } from "../../../utils/math";
import { placeWhole } from "@/lib/pure/accounts/place-whole";
import { debitByBalance } from "./debit-by-balance";

/** Whose money an amount is: person id → weight (each owner's RMD drawn,
 *  each person's Social Security, each owner's share of a conversion). Empty:
 *  no owner is known. */
export type OwnerWeights = ReadonlyMap<number, number>;

type Parts = readonly IndividualAccountInput[];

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

/** A person's own parts in `target`, and its joint parts (no owner). */
const ownParts = (target: Parts, personId: number) =>
  target.filter((ia) => ia.ownerPersonId === personId);
const jointParts = (target: Parts) =>
  target.filter((ia) => ia.ownerPersonId === undefined);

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
    const own = ownParts(target, personId);
    if (own.length > 0) return { key: `own ${personId}`, parts: own };
    const joint = jointParts(target);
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

/** Takes `amount` from `target`: each owner's share from their own parts, then from the joint
 *  parts, each by balance and at most what they hold; the rest from all of `target` by balance.
 *  With no owner, all of it from `target` by balance. */
export function debitByOwner(
  ledger: { balances: Map<string, number>; keyOf: IndKeyFn },
  target: Parts,
  owners: OwnerWeights,
  amount: number,
): void {
  const holds = (parts: Parts) =>
    sumBy(parts, (ia) =>
      Math.max(0, ledger.balances.get(ledger.keyOf(ia)) ?? 0),
    );
  let rest = roundToCents(amount);
  for (const { personId, share } of ownerShares(owners, rest)) {
    let left = share;
    for (const parts of [ownParts(target, personId), jointParts(target)]) {
      const take = roundToCents(Math.min(left, holds(parts)));
      debitByBalance(ledger, parts, take);
      left = roundToCents(left - take);
      rest = roundToCents(rest - take);
    }
  }
  debitByBalance(ledger, target, rest);
}
