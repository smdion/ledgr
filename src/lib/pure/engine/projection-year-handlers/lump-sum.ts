/** A year's lump sums: in a retirement year what they pay of its need first (`lumpSumsPastNeed`),
 *  then what lands on the account parts (`applyLumpSums`, working years too). */
import {
  isRetirementMoney,
  isTaxableCategory,
} from "../../../config/account-types";
import { roundToCents } from "../../../utils/math";
import type { LumpSum } from "../types/year-overrides";
import type { ProjectionContext, ProjectionLoopState } from "./types";
import { lumpSumParts, runLumpSums } from "../lump-sum-targets";
import { equalShares, inflowShares } from "../individual-accounts/part-weights";
import { placeWhole } from "@/lib/pure/accounts/place-whole";

/** A lump sum, and how much of it lands in its account. */
type LandingLumpSum = { lumpSum: LumpSum; amount: number };

/** A lump sum that is cash to spend: taxed money for a Retirement brokerage. One headed for a
 *  Traditional, Roth or HSA account stays that account's money, and Portfolio money is never spent
 *  on retirement. */
const isCashToSpend = (ls: LumpSum) =>
  isRetirementMoney(ls.targetParentCategory) &&
  isTaxableCategory(ls.targetAccount);

/** The lump sums against a retirement year's after-tax `need`, in saved order: what they pay of it
 *  (`toNeed`) and what of each still lands. With a need of 0 each lands whole. */
export function lumpSumsPastNeed(lumpSums: readonly LumpSum[], need: number) {
  let due = need;
  const landing = lumpSums.map((lumpSum): LandingLumpSum => {
    const paid = isCashToSpend(lumpSum) ? Math.min(due, lumpSum.amount) : 0;
    due -= paid;
    return { lumpSum, amount: roundToCents(lumpSum.amount - paid) };
  });
  return { toNeed: roundToCents(need - due), landing };
}

/**
 * Lands the year's lump sums, one-time money, on the account parts (`state.indBalance`); the
 * settled point after the flow gives the categories and the tax buckets.
 */
export function applyLumpSums(
  landing: readonly LandingLumpSum[],
  ctx: ProjectionContext,
  state: ProjectionLoopState,
): void {
  const { indAccounts, indKey, lumpSumTargets } = ctx;
  const { indBalance } = state;
  const run = runLumpSums(
    landing.map((l) => l.lumpSum),
    lumpSumTargets,
  );

  landing.forEach(({ amount }, n) => {
    // Its parts take it, by balance when its target is no single part
    const targets = lumpSumParts(run[n]!, indAccounts);
    const shares = inflowShares(
      targets.map((ia) => Math.max(0, indBalance.get(indKey(ia)) ?? 0)),
      equalShares(targets.length),
    );
    const placed = placeWhole(
      amount,
      shares.map((s) => amount * s),
    );
    targets.forEach((ia, i) => {
      const key = indKey(ia);
      indBalance.set(key, (indBalance.get(key) ?? 0) + placed[i]!);
    });
  });
}
