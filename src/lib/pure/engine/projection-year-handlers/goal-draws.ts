import {
  followDrawsOnCopies,
  groupBasisRatio,
  saleForNet,
  sellAtCost,
} from "../brokerage-basis";
import type { BrokerageDraw } from "../types/year-overrides";
import { roundToCents } from "../../../utils/math";
import type { ProjectionReason } from "../../../config/projection-notes";
import { withSaleGains, yearGainsTax, type GainsYear } from "../year-gains-tax";
import {
  distributeGoalWithdrawal,
  goalFundingAccounts,
  goalFundingBalance,
} from "../individual-accounts/withdrawals";
import { runGapYearDraw } from "../gap-year-draw";
import type { GapYearNeed } from "../gap-year-need";
import { refreshViews } from "./settle";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** A gap year's spending and any year's RMDs, drawn from the accounts before growth. */
export function yearGapDraw(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  gapNeed: GapYearNeed | null,
  routeWarnings: ProjectionReason[],
) {
  const gapRun = gapNeed ? runGapYearDraw(ctx, state, gapNeed) : null;
  if (gapRun) routeWarnings.push(...gapRun.warnings);
  return { gapRun, gapDraw: gapRun?.draw ?? null };
}

/** One draw from the Portfolio brokerages after growth: at most what they hold, priced at their
 *  basis, its gain taxed on the year's income so far (`yearGainsTax`), which then holds it. A
 *  goal's draw (`afterTax`) nets its target after that tax. The next draw reads the new totals. */
function drawPortfolioBrokerage(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  wanted: number,
  terms: { afterTax: boolean; year: GainsYear },
): BrokerageDraw {
  const { indAccounts, indKey } = ctx;
  const { indBalance, brokBasis } = state;
  const ledger = [indAccounts, indKey, indBalance, brokBasis] as const;
  const funding = goalFundingAccounts(indAccounts);
  const ratio = groupBasisRatio(funding, indKey, indBalance, brokBasis);
  const taxOn = (gains: number) => yearGainsTax(terms.year, gains);
  const sale = terms.afterTax ? saleForNet(wanted, ratio ?? 1, taxOn) : wanted;
  const drawAmount = roundToCents(
    Math.min(sale, goalFundingBalance(indAccounts, indKey, indBalance)),
  );
  if (drawAmount <= 0 || ratio === undefined)
    return { amount: 0, basisPortion: 0, gainsPortion: 0, taxCost: 0 };
  const { basisPortion, gainsPortion } = sellAtCost(drawAmount, ratio);
  const taxCost = taxOn(gainsPortion);
  followDrawsOnCopies(...ledger, (p) =>
    distributeGoalWithdrawal(drawAmount, indAccounts, indKey, p),
  ).land();
  refreshViews(ctx, state);
  terms.year.income = withSaleGains(terms.year, gainsPortion);
  return { amount: drawAmount, basisPortion, gainsPortion, taxCost };
}

/** This working year's planned brokerage withdrawals, then each goal's draw by priority, from
 *  Portfolio money, priced on the year `pricedOn` builds when one draws. `income` holds the gains. */
export function brokerageGoalDraws(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  terms: { year: number; pricedOn: () => GainsYear },
  routeWarnings: ProjectionReason[],
) {
  const all = ctx.input.brokerageWithdrawals ?? [];
  const planned = all.filter((w) => w.year === terms.year);
  const yearGoals = ctx.brokerageGoalsByYear.get(terms.year) ?? [];
  if (planned.length + yearGoals.length === 0)
    return { goalWithdrawals: [], brokerageWithdrawals: [] };
  const pricing = terms.pricedOn();
  const draw = (wanted: number, afterTax: boolean) =>
    drawPortfolioBrokerage(ctx, state, wanted, { afterTax, year: pricing });
  const brokerageWithdrawals = planned.map((w) => ({
    id: w.id,
    ...(w.label ? { label: w.label } : {}),
    requested: w.amount,
    ...draw(w.amount, false),
  }));
  const goalWithdrawals = yearGoals.map((goal) => {
    const drawn = draw(goal.targetAmount, true);
    const net = roundToCents(drawn.amount - drawn.taxCost);
    const note = { goal: goal.name, partFunded: drawn.amount > 0 };
    if (!note.partFunded || net < goal.targetAmount)
      routeWarnings.push({ kind: "brokerage-goal-short", ...note });
    return { goalId: goal.id, name: goal.name, ...drawn };
  });
  return { goalWithdrawals, brokerageWithdrawals, income: pricing.income };
}
