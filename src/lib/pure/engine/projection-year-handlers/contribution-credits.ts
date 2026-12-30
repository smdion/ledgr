import { followInflows } from "../brokerage-basis";
import type { AccumulationSlot } from "../types/routing";
import { roundToCents, sumBy } from "../../../utils/math";
import type { EngineAccumulationYear } from "../types/projection-result";
import { distributeContributions } from "../individual-accounts/contributions";
import { accrueIndividualBasis } from "../individual-accounts/ledger";
import { applyLumpSums, lumpSumsPastNeed } from "./lump-sum";
import type { ProjectionContext, ProjectionLoopState } from "./types";

/** The year's contribution totals. */
export function yearContributionTotals(slots: AccumulationSlot[]) {
  return {
    totalEmployee: roundToCents(sumBy(slots, (s) => s.employeeContrib)),
    totalEmployer: roundToCents(sumBy(slots, (s) => s.employerMatch)),
    totalRoth: roundToCents(sumBy(slots, (s) => s.rothContrib)),
    totalTraditional: roundToCents(sumBy(slots, (s) => s.traditionalContrib)),
  };
}

/** The year's lump sums (one-time injections, not subject to IRS limits)
 *  credited whole to their account parts: cash in, so new basis in a
 *  brokerage account. The contributions' parts follow in distributeYearContributions. */
export function creditYearLumpSums(
  config: EngineAccumulationYear["config"],
  ctx: ProjectionContext,
  state: ProjectionLoopState,
) {
  const { indAccounts, indKey } = ctx;
  followInflows(indAccounts, indKey, state.indBalance, state.brokBasis, () =>
    applyLumpSums(lumpSumsPastNeed(config.lumpSums, 0).landing, ctx, state),
  );
}

/** The year's contributions, match and ramp, spread to each account. */
export function distributeYearContributions(
  contributionSpecs: ProjectionLoopState["contributionSpecs"],
  cappedAmounts: readonly number[],
  indAccounts: ProjectionContext["indAccounts"],
  indKey: ProjectionContext["indKey"],
  indBalance: ProjectionLoopState["indBalance"],
  brokBasis: ProjectionLoopState["brokBasis"],
  slots: AccumulationSlot[],
  indParentCat: ProjectionContext["indParentCat"],
  specToAccount: ProjectionLoopState["specToAccount"],
  accountsWithSpecs: ProjectionLoopState["accountsWithSpecs"],
  specCuts: readonly number[],
  proRate: number,
  useRealContributions: boolean,
  rampAmount: number,
  matchBySpec: readonly number[],
  indBasis: ProjectionLoopState["indBasis"],
) {
  // Contributions, match and the ramp are cash in: new basis.
  const { indContributions, indMatch, indIntentional, indRamp } = followInflows(
    indAccounts,
    indKey,
    indBalance,
    brokBasis,
    () =>
      distributeContributions({
        slots,
        contributionSpecs: contributionSpecs ?? [],
        cappedAmounts,
        indAccounts,
        indKey,
        indBalance,
        indParentCat,
        specToAccount,
        accountsWithSpecs,
        specCuts,
        proRate,
        useRealContributions,
        rampAmount,
        matchBySpec,
      }),
  );
  // Tracked Roth basis grows by this year's contribution, which excludes
  // employer match (roth-basis-tracking.ts's docblock says why).
  accrueIndividualBasis(indAccounts, indKey, indBasis, indContributions);

  return { indContributions, indMatch, indIntentional, indRamp };
}
