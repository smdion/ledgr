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
