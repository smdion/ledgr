/** The decumulation year's unmet need: what the year couldn't fund. */
import { roundToCents } from "../../../utils/math";
import { shortfallFloor } from "../gap-year-draw";
import type { DecumulationYear } from "./types";
import type { RepricedFlow } from "./conversion-year-reprice";
import { yearExpensePart } from "./expense-need";
import { payIrmaaCharge, type IrmaaCharge } from "./irmaa-charge";
import { portfolioPartOfUnmet } from "./shortfall-parts";
import { judgeShortfall, unmetOnRow } from "./shortfall-verdict";

/** The unmet need, its Portfolio part, the one-time expense's part, and IRMAA paid. */
export function fundingShortfallForYear(
  state: { portfolioWithdrawal: number | null },
  thisYear: DecumulationYear,
  flow: RepricedFlow,
  { irmaa }: { irmaa: IrmaaCharge },
) {
  const { totalWithdrawal } = flow.rmd;
  const { taxCost } = flow.repriced;
  const { penaltyCost, surplusCredit } = flow.parts;
  const { afterTaxNeed } = flow.need.recurring;
  const { routedUnmetNeed } = flow.route;
  const delivered = totalWithdrawal - taxCost - penaltyCost;
  const expense = yearExpensePart(flow.need, { totalWithdrawal, delivered });
  const deliveredAfterTax = roundToCents(delivered - expense.paidFromDraw);
  const irmaaPayment = payIrmaaCharge(irmaa, state, thisYear, {
    deliveredAfterTax: deliveredAfterTax - expense.fromSocialSecurity,
  });
  // Withdrawal-sized: what couldn't leave the portfolio; else need less delivered and SS surplus.
  const { spendingShare } = thisYear.setup;
  const drawn = totalWithdrawal - expense.withdrawal;
  const needGap = roundToCents(
    state.portfolioWithdrawal !== null
      ? Math.max(0, state.portfolioWithdrawal * spendingShare - drawn)
      : Math.max(0, afterTaxNeed - deliveredAfterTax - surplusCredit(taxCost)),
  );
  const floor = shortfallFloor(afterTaxNeed);
  const cost = taxCost + penaltyCost - expense.taxCost;
  const byDesign = thisYear.taxRates.grossUpForTaxes === false ? cost : 0;
  const { unpaid } = irmaaPayment;
  const gap = { spending: needGap, unpaid, expense: expense.unmetNeed };
  const verdict = judgeShortfall(gap, byDesign, floor);
  // Routing fell short (its own figure is gross dollars, not need) or a material gap.
  const { fundingShortfall } = verdict;
  const shown = routedUnmetNeed !== undefined || fundingShortfall > floor;
  return {
    irmaaPayment,
    deliveredAfterTax,
    expense,
    shortfallMaterialityFloor: floor,
    unmet: unmetOnRow(shown, fundingShortfall, state, needGap > floor),
    ...verdict,
    nonRetirementShortfall: portfolioPartOfUnmet(flow.route, fundingShortfall),
  };
}
