import type { RelocationReason } from "@/lib/config/relocation-reasons";

/** The large purchases a move in `moveYear` makes: those from that year on, and those dated before
 *  `yearZero`, owned already. One dated between is never made: no cash, loan payments or upkeep. */
export function purchasesOfMove<P extends { purchaseYear: number }>(
  purchases: readonly P[],
  moveYear: number,
  yearZero: number,
): P[] {
  return purchases.filter(
    (p) => p.purchaseYear < yearZero || p.purchaseYear >= moveYear,
  );
}

/** A reason per purchase that a move in each of `moveYears` skips (null: no such move). */
export function skippedPurchaseReasons(
  purchases: readonly { name: string; purchaseYear: number }[],
  moveYears: readonly (number | null)[],
  yearZero: number,
): RelocationReason[] {
  return [...new Set(moveYears)].flatMap((moveYear) => {
    if (moveYear === null) return [];
    const made = new Set(purchasesOfMove(purchases, moveYear, yearZero));
    return purchases
      .filter((p) => !made.has(p))
      .map((p) => ({
        kind: "large-purchase-before-move" as const,
        name: p.name,
        year: p.purchaseYear,
        moveYear,
      }));
  });
}
