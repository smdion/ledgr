/**
 * Relocation calculator: current vs relocation budget — expense and left-over impact, the FI
 * target per scenario and the added nest egg, and the large purchases' monthly cost. The year by
 * year figures come from the FI projection (relocation-projection.ts).
 */
import type {
  RelocationInput,
  RelocationLargePurchase,
  RelocationResult,
} from "./relocation.types";
import {
  roundToCents,
  calculateLoanMonthlyPayment,
  safeDivide,
} from "../../utils/math";
import { fiTargetNeed, relocationFiTargets } from "../net-worth/fi-target";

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

/** Steady-state monthly cost in today's dollars of the purchases `made`, out of those `listed`: ongoing costs, and payments of loans still running in the last listed purchase year. */
export function steadyStateMonthly(
  listed: PurchasePrecomputed[],
  made: PurchasePrecomputed[],
): number {
  const lastYear = Math.max(...listed.map((pc) => pc.purchaseYear));
  return purchaseMonthlyForYear(lastYear, made, 1);
}

export function calculateRelocation(input: RelocationInput): RelocationResult {
  const { current, relocation, largePurchases, retirementAge, withdrawalRate } =
    input;
  const currentAnnual = roundToCents(current.monthlyExpenses * 12);
  const relocationAnnual = roundToCents(relocation.monthlyExpenses * 12);
  const annualDelta = roundToCents(relocationAnnual - currentAnnual);
  const monthlyDelta = roundToCents(
    relocation.monthlyExpenses - current.monthlyExpenses,
  );
  // A decimal fraction (0.40 = 40%), as every *Percent/*Rate field in the engine.
  const percentIncrease = safeDivide(annualDelta, currentAnnual, 0);

  // No projection here says which move is shown, so every purchase counts.
  const purchases = precomputePurchases(largePurchases);
  const ssMonthly = steadyStateMonthly(purchases, purchases);

  // Left over after spending, as a share of salary (not a savings rate)
  const currentLeftOverRate =
    roundToCents(
      safeDivide(
        current.combinedSalary - currentAnnual,
        current.combinedSalary,
        0,
      ) * 100,
    ) / 100;
  const relocationLeftOverRate =
    roundToCents(
      safeDivide(
        relocation.combinedSalary - relocationAnnual,
        relocation.combinedSalary,
        0,
      ) * 100,
    ) / 100;
  const leftOverRateDrop =
    roundToCents((currentLeftOverRate - relocationLeftOverRate) * 100) / 100;

  // Relocation's spending adds the steady-state purchase costs: permanent expenses.
  const fiTargets = relocationFiTargets(
    { current: currentAnnual, relocation: relocationAnnual + ssMonthly * 12 },
    input.fiSpending,
    withdrawalRate,
  );
  const toCents = (t: number | null) => (t === null ? null : roundToCents(t));
  const currentFiTarget = toCents(fiTargets.current);
  const relocationFiTarget = toCents(fiTargets.relocation);
  const additionalNestEgg = roundToCents(
    fiTargetNeed(relocationFiTarget) - fiTargetNeed(currentFiTarget),
  );

  return {
    current: {
      annualExpenses: currentAnnual,
      leftOverRate: currentLeftOverRate,
      fiTarget: currentFiTarget,
    },
    relocation: {
      annualExpenses: relocationAnnual,
      leftOverRate: relocationLeftOverRate,
      fiTarget: relocationFiTarget,
    },
    annualExpenseDelta: annualDelta,
    monthlyExpenseDelta: monthlyDelta,
    percentExpenseIncrease: percentIncrease,
    leftOverRateDrop,
    additionalNestEggNeeded: additionalNestEgg,
    steadyStateMonthlyFromPurchases: ssMonthly,
    retirementAge,
    reasons: [],
  };
}
