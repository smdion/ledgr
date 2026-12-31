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
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  sized: {
    contributionSpecs: ProjectionLoopState["contributionSpecs"];
    slots: AccumulationSlot[];
    /** Each spec's capped money, part-year cut and employer match, in spec order. */
    cappedAmounts: readonly number[];
    specCuts: readonly number[];
    matchBySpec: readonly number[];
    proRate: number;
    useRealContributions: boolean;
    rampAmount: number;
  },
) {
  const { indAccounts, indKey, indParentCat } = ctx;
  const { indBalance, indBasis, brokBasis } = state;
  const { specToAccount, accountsWithSpecs } = state;
  // Contributions, match and the ramp are cash in: new basis.
  const { indContributions, indMatch, indIntentional, indRamp } = followInflows(
    indAccounts,
    indKey,
    indBalance,
    brokBasis,
    () =>
      distributeContributions({
        slots: sized.slots,
        contributionSpecs: sized.contributionSpecs ?? [],
        cappedAmounts: sized.cappedAmounts,
        indAccounts,
        indKey,
        indBalance,
        indParentCat,
        specToAccount,
        accountsWithSpecs,
        specCuts: sized.specCuts,
        proRate: sized.proRate,
        useRealContributions: sized.useRealContributions,
        rampAmount: sized.rampAmount,
        matchBySpec: sized.matchBySpec,
      }),
  );
  // Tracked Roth basis grows by this year's contribution, which excludes
  // employer match (roth-basis-tracking.ts's docblock says why).
  accrueIndividualBasis(indAccounts, indKey, indBasis, indContributions);

  return { indContributions, indMatch, indIntentional, indRamp };
}
