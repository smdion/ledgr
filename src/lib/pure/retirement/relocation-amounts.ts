/** A relocation scenario's stored amounts as read. Imports by path and only what it needs: the
 *  migrator bundles this file (v0128-held-relocation.ts). */
import type {
  LargePurchaseReadField,
  RelocationReason,
  RelocationSide,
} from "../../config/relocation-reasons";
import type { RelocationLargePurchase } from "./relocation.types";

/** A comparison's two typed monthly amounts as stored, null where a scenario has none, and the
 *  relocation side's yearly one, read in place of its monthly one when the request sends it. */
export type TypedAmounts = {
  currentExpenseOverride: number | null;
  relocationExpenseOverride: number | null;
  relocationYearlyExpense?: number | null;
};

/**
 * Each scenario's typed monthly amount as read, and a reason per one read as none. A negative
 * amount (the save refuses one; a stored scenario can hold one) reads as none, so that scenario
 * spends its Budget Profile.
 */
export function readTypedAmounts(typed: TypedAmounts): {
  current: number | null;
  relocation: number | null;
  reasons: RelocationReason[];
} {
  const reasons: RelocationReason[] = [];
  const read = (amount: number | null, side: RelocationSide) => {
    if (amount === null || amount >= 0) return amount;
    reasons.push({ kind: "typed-amount-below-zero", side, monthly: amount });
    return null;
  };
  const yearly = typed.relocationYearlyExpense ?? null;
  return {
    current: read(typed.currentExpenseOverride, "current"),
    relocation:
      yearly === null
        ? read(typed.relocationExpenseOverride, "relocation")
        : yearly / 12,
    reasons,
  };
}

const atLeastZero = (stored: number) => Math.max(0, stored);
const rateFromZeroToOne = (stored: number) => Math.min(1, atLeastZero(stored));
const wholeYearsToFifty = (stored: number) =>
  Math.min(50, atLeastZero(Math.round(stored)));

/** Each large purchase field and the nearest value to a stored one that the save takes. */
export const PURCHASE_FIELD_READS: readonly [
  LargePurchaseReadField,
  (stored: number) => number,
][] = [
  ["purchasePrice", atLeastZero],
  ["downPaymentPercent", rateFromZeroToOne],
  ["loanRate", rateFromZeroToOne],
  ["loanTermYears", wholeYearsToFifty],
  ["ongoingMonthlyCost", atLeastZero],
  ["saleProceeds", atLeastZero],
];

/**
 * Each large purchase as read, and a reason per field read differently. A stored purchase can hold
 * a value the save refuses; that field reads as the nearest value the save takes. A financed
 * purchase with no loan term has no figure on the page: relocationRefusal refuses its scenario.
 */
export function readLargePurchases(
  purchases: readonly RelocationLargePurchase[],
): { purchases: RelocationLargePurchase[]; reasons: RelocationReason[] } {
  const reasons: RelocationReason[] = [];
  const read = purchases.map((purchase) => {
    const readPurchase = { ...purchase };
    for (const [field, nearest] of PURCHASE_FIELD_READS) {
      const stored = purchase[field];
      if (stored === undefined) continue;
      const value = nearest(stored);
      if (value === stored) continue;
      readPurchase[field] = value;
      reasons.push({
        kind: "large-purchase-field-read",
        name: purchase.name,
        field,
        stored,
        read: value,
      });
    }
    return readPurchase;
  });
  return { purchases: read, reasons };
}

/** A comparison's typed amounts and large purchases as the projection reads them, the typed amounts' reasons, and the purchases' as `notes`, which the banner lists after every reason. */
export function readScenarioAmounts(
  scenario: TypedAmounts & {
    largePurchases: readonly RelocationLargePurchase[];
  },
) {
  const typed = readTypedAmounts(scenario);
  const purchases = readLargePurchases(scenario.largePurchases);
  return {
    current: typed.current,
    relocation: typed.relocation,
    largePurchases: purchases.purchases,
    reasons: typed.reasons,
    notes: purchases.reasons,
  };
}
