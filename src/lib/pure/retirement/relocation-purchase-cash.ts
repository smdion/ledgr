/** A relocation's large purchases' money in the FI projection, a year at a time: each purchase
 *  year's net cash, as the analysis card nets it (`purchasePortfolioImpactForYear`), and once
 *  retired their loan payments and upkeep, which a working year's budget holds. */
import { overflowTargetCategory } from "@/lib/config/account-types";
import type { RelocationReason } from "@/lib/config/relocation-reasons";
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { isWorkingYear, retiredShareOfYear } from "@/lib/pure/engine";
import type {
  AccumulationOverride,
  OneTimeExpense,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import {
  precomputePurchases,
  purchaseMonthlyForYear,
  purchasePortfolioImpactForYear,
} from "@/lib/pure/retirement/relocation";
import {
  purchasesOfMove,
  skippedPurchaseReasons,
} from "@/lib/pure/retirement/relocation-move-purchases";
import type { RelocationLargePurchase } from "@/lib/pure/retirement/relocation.types";
import { flatDeflator } from "@/lib/pure/simulation/dollars";
import { roundToCents } from "@/lib/utils/math";

type RunYears = Pick<
  ProjectionInput,
  | "asOfDate"
  | "inflationRate"
  | "retirementYear"
  | "retirementYearWorkMonths"
  | "projectionEndYear"
>;

/** A year's purchase money: its purchases' net cash, less, in a retirement year, the retired
 *  months' loan payments and upkeep (grown by `priceIndex`) of every purchase made by then. One
 *  figure, so a sale pays its own year's payments first. Its label names the purchases behind it. */
function yearMoney(
  purchases: readonly RelocationLargePurchase[],
  purchased: ReturnType<typeof precomputePurchases>,
  run: RunYears,
  year: number,
  priceIndex: number,
) {
  const retired = !isWorkingYear(run, year);
  const monthlyOf = (bought: typeof purchased) =>
    retired ? purchaseMonthlyForYear(year, bought, priceIndex) : 0;
  const monthly = monthlyOf(purchased);
  const running = monthly * MONTHS_PER_YEAR * retiredShareOfYear(run, year);
  const net = purchasePortfolioImpactForYear(year, purchased) - running;
  const label = purchases
    .filter((p, i) => p.purchaseYear === year || monthlyOf([purchased[i]!]) > 0)
    .map((p) => p.name)
    .join(", ");
  return { net: roundToCents(net), label };
}

/** The purchase money of a move in a year, through the projection's last year (`from`). A year that
 *  pays out is a one-time expense, drawn from retirement money with its tax. One that nets a gain
 *  is a lump sum into retirement money, joined to the run's accumulation overrides. */
export function purchaseCash(
  purchases: readonly RelocationLargePurchase[],
  run: RunYears,
) {
  const from = (
    start: number,
    overrides: readonly AccumulationOverride[],
  ): Pick<ProjectionInput, "oneTimeExpenses" | "accumulationOverrides"> => {
    const oneTimeExpenses: OneTimeExpense[] = [];
    const gains: AccumulationOverride[] = [];
    const yearZero = run.asOfDate.getFullYear();
    const prices = flatDeflator(yearZero, run.inflationRate);
    const made = purchasesOfMove(purchases, start, yearZero);
    const purchased = precomputePurchases(made);
    for (let year = start; year <= run.projectionEndYear; year++) {
      const { net, label } = yearMoney(
        made,
        purchased,
        run,
        year,
        prices.indexOf(year),
      );
      if (net < 0) oneTimeExpenses.push({ year, amount: -net, label });
      if (net > 0) gains.push({ year, lumpSums: [gainLumpSum(net, label)] });
    }
    return {
      oneTimeExpenses,
      accumulationOverrides: [...overrides, ...gains].sort(
        (a, b) => a.year - b.year,
      ),
    };
  };
  /** A reason per purchase year past the projection's last year, whose cash the run leaves out. */
  const leftOut = (start: number): RelocationReason[] =>
    [...new Set(purchases.map((p) => p.purchaseYear))]
      .filter((year) => year >= start && year > run.projectionEndYear)
      .sort((a, b) => a - b)
      .map((year) => ({
        kind: "large-purchase-left-out" as const,
        names: purchases
          .filter((p) => p.purchaseYear === year)
          .map((p) => p.name),
        year,
        net: purchasePortfolioImpactForYear(
          year,
          precomputePurchases([...purchases]),
        ),
      }))
      .filter((y) => y.net !== 0);
  const skippedBy = (...moveYears: (number | null)[]) =>
    skippedPurchaseReasons(purchases, moveYears, run.asOfDate.getFullYear());
  return { from, leftOut, skippedBy };
}

/** A net gain as a lump sum into retirement money's overflow-target account. */
function gainLumpSum(amount: number, label: string) {
  return {
    amount,
    targetAccount: overflowTargetCategory(),
    targetParentCategory: "Retirement" as const,
    label,
  };
}

/** Each purchase year's net effect on retirement money, for the projection's rows. */
export function purchaseImpactByYear(
  purchases: ReturnType<typeof precomputePurchases>,
): Map<number, number> {
  return new Map(
    purchases.map((p) => [
      p.purchaseYear,
      purchasePortfolioImpactForYear(p.purchaseYear, purchases),
    ]),
  );
}
