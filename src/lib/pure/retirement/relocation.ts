/**
 * A relocation's large purchases: each one's cash, loan payments and ongoing costs, by year. The
 * move's effects come from the FI projection (relocation-projection.ts).
 */
import type { RelocationLargePurchase } from "./relocation.types";
import {
  calculateLoanMonthlyPayment,
  roundToCents,
  sumBy,
} from "../../utils/math";

/** Pre-computed per-purchase data, read a year at a time. */
type PurchasePrecomputed = {
  cashOutlay: number; // withdrawn from portfolio in purchase year
  saleProceeds: number; // added back to portfolio in purchase year
  monthlyPayment: number; // loan payment (0 if all-cash)
  paymentStartYear: number;
  paymentEndYear: number; // exclusive — last year with payments is paymentEndYear - 1
  ongoingMonthlyCost: number; // ongoing costs from purchase year onward
  purchaseYear: number;
};

export function precomputePurchases(
  purchases: RelocationLargePurchase[],
): PurchasePrecomputed[] {
  return purchases.map((p) => {
    const downPercent = p.downPaymentPercent ?? 1; // default = all-cash
    const cashOutlay = roundToCents(p.purchasePrice * downPercent);
    const financedPrincipal = roundToCents(p.purchasePrice * (1 - downPercent));
    const termYears = p.loanTermYears ?? 0;
    const monthlyPayment = roundToCents(
      calculateLoanMonthlyPayment(
        financedPrincipal,
        p.loanRate ?? 0,
        termYears,
      ),
    );

    return {
      cashOutlay,
      saleProceeds: p.saleProceeds ?? 0,
      monthlyPayment,
      paymentStartYear: p.purchaseYear,
      paymentEndYear: p.purchaseYear + termYears,
      ongoingMonthlyCost: p.ongoingMonthlyCost ?? 0,
      purchaseYear: p.purchaseYear,
    };
  });
}

/** A year's monthly cost of the purchases made by then: loan payments, flat, and ongoing costs,
 *  typed in today's dollars and grown by `priceIndex` (1 = today's dollars). */
export function purchaseMonthlyForYear(
  year: number,
  pcs: PurchasePrecomputed[],
  priceIndex: number,
): number {
  let total = 0;
  for (const pc of pcs) {
    if (year < pc.purchaseYear) continue;
    total += pc.ongoingMonthlyCost * priceIndex;
    if (year >= pc.paymentStartYear && year < pc.paymentEndYear) {
      total += pc.monthlyPayment;
    }
  }
  return roundToCents(total);
}

/** A year's purchases' net effect on retirement money: sale proceeds less cash outlays (negative = a draw). */
export function purchasePortfolioImpactForYear(
  year: number,
  pcs: PurchasePrecomputed[],
): number {
  let impact = 0;
  for (const pc of pcs) {
    if (pc.purchaseYear === year) impact += pc.saleProceeds - pc.cashOutlay;
  }
  return roundToCents(impact);
}

/** The purchases' ongoing costs a month, today's dollars: what they add to spending for good, so
 *  what the FI target counts. A loan's payments end, so they aren't in it: the runs pay them in
 *  their years (`purchaseMonthlyForYear`). */
export function ongoingMonthlyCost(pcs: PurchasePrecomputed[]): number {
  return roundToCents(sumBy(pcs, (pc) => pc.ongoingMonthlyCost));
}
