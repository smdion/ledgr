/** The Milestones rebalance headline in words. Each number and class goes through `say`, so the
 *  page writes them as text and the reading keeps each one as a figure. */
import { REBALANCE_BANDS } from "@/lib/config/milestones";
import { formatNumber } from "@/lib/utils/format";
import { formatPoints } from "@/lib/utils/percent";

export type RebalanceSay = {
  /** How many classes are outside the band. */
  count: (amount: number) => string;
  /** A class by its name. */
  name: (name: string) => string;
  /** How far a class is from its target, in points. */
  gap: (share: number) => string;
};

export type OutsideClass = {
  name: string;
  /** Share less target: above zero is over target. */
  gap: number;
};

/** The 5/25 band (REBALANCE_BANDS): off by more than 5 points, or by more than 25% of a target
 *  of at least 5%. The one band rule: the rebalance milestone, cash drag and the asset mix read it. */
export function outsideRebalanceBand(share: number, target: number): boolean {
  const gap = Math.abs(share - target);
  return (
    gap > REBALANCE_BANDS.absolute ||
    (target >= REBALANCE_BANDS.relativeMinTarget &&
      gap > REBALANCE_BANDS.relative * target)
  );
}

/** The classes with a target that sit outside their band, each with its gap to the target:
 *  the one list the rebalance headline and the asset mix reading both read. */
export function outsideClasses(
  classes: readonly {
    name: string;
    share: number;
    targetShare: number | null;
  }[],
): OutsideClass[] {
  return classes.flatMap((c) =>
    c.targetShare !== null && outsideRebalanceBand(c.share, c.targetShare)
      ? [{ name: c.name, gap: c.share - c.targetShare }]
      : [],
  );
}

/** The words as the page writes its numbers. */
export const REBALANCE_TEXT: RebalanceSay = {
  count: (amount) => formatNumber(amount),
  name: (name) => name,
  gap: (share) => formatPoints(share),
};

/** "2 asset classes outside the rebalancing band: Bonds 5.0 pts under target · …". */
export function rebalanceHeadline(
  outside: readonly OutsideClass[],
  say: RebalanceSay,
): string {
  // The `say` callbacks run in the order the sentence writes them.
  const count = say.count(outside.length);
  const gaps = outside
    .map(
      (c) =>
        `${say.name(c.name)} ${say.gap(c.gap)} ${c.gap > 0 ? "over" : "under"} target`,
    )
    .join(" · ");
  return `${count} asset class${outside.length === 1 ? "" : "es"} outside the rebalancing band: ${gaps}`;
}
