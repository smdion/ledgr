/** The Relocation shapes Ledgr doesn't cover: the save refuses each, and a scenario already saved in
 *  one shows its message in place of a result. */
import type { RelocationRefusal } from "@/lib/config/relocation-reasons";
import { isWorkingYear } from "@/lib/pure/engine";
import type { RelocationLargePurchase } from "@/lib/pure/retirement/relocation.types";

/** The first shape in `scenario` Ledgr doesn't cover; null when it covers them all. `plan` is the
 *  projection's first year and the year withdrawals start (null: no Retirement Profile yet). While
 *  someone still works, a move from the retirement year on isn't covered. A household already retired
 *  in the first year can move in any year: it spends its Retirement budget before and after. */
export function relocationRefusal(
  scenario: {
    moveYear: number | null;
    largePurchases: readonly RelocationLargePurchase[];
  },
  plan: { yearZero: number; withdrawalsStartYear: number | null },
): RelocationRefusal | null {
  const { moveYear, largePurchases } = scenario;
  const { yearZero, withdrawalsStartYear } = plan;
  if (
    moveYear !== null &&
    withdrawalsStartYear !== null &&
    isWorkingYear({ withdrawalsStartYear }, yearZero) &&
    !isWorkingYear({ withdrawalsStartYear }, moveYear)
  )
    return {
      kind: "move-after-retirement",
      moveYear,
      retirementYear: withdrawalsStartYear,
      latestYear: withdrawalsStartYear - 1,
    };
  for (const purchase of largePurchases) {
    const { name, purchaseYear, downPaymentPercent, loanTermYears } = purchase;
    if (moveYear !== null && purchaseYear < moveYear)
      return {
        kind: "purchase-before-move",
        name,
        year: purchaseYear,
        moveYear,
      };
    // No down payment typed is all cash. A term is read as whole years, so one that rounds to 0
    // is no term.
    const financed = downPaymentPercent !== undefined && downPaymentPercent < 1;
    const hasTerm =
      loanTermYears !== undefined && Math.round(loanTermYears) >= 1;
    if (financed && !hasTerm)
      return { kind: "purchase-loan-no-term", name, year: purchaseYear };
  }
  return null;
}
