/**
 * Tracked Roth basis per account and projected year: seeded from `rothBasisMeta`, grown by
 * contributions and conversions, drawn down by withdrawals (slicing a flow, not a balance).
 */
import { roundToCents } from "@/lib/utils/math";
import type { RothBasisMeta } from "@/lib/pure/accounts/account-balances.types";
import type { BasisBelowZero } from "@/lib/pure/accounts/stored-roth-basis";

/** Running per-account Roth basis state for one projected year. */
export type RothBasisState = {
  contributionBasis: number;
  /** Everything converted into this account and still in it. Its years aren't kept: the
   *  five-year clocks aren't modelled (docs/CALCULATIONS.md RET-21). */
  conversionBasis: number;
  /** `account_basis.year` this state was seeded from; null when the
   *  household has no row for this account at all (basis starts at 0 and
   *  grows only from modeled contributions). */
  sourceYear: number | null;
  /** From `account_basis.isSeeded` — a carried-forward, never-reviewed
   *  row. Carried into the UI disclosure, not acted on differently here. */
  isSeeded: boolean;
  /** `sourceYear < projectionStartYear`: years before the projection aren't modeled,
   *  so tracked basis understates real basis; surfaced as `roth.basisUncertain`. */
  stale: boolean;
  /** The seed row's figures below zero, read as 0 (`readStoredRothBasis`). */
  belowZero?: BasisBelowZero;
};

/** Whether tracked basis may understate real basis: its seed row is stale,
 *  auto-seeded, or held a figure below zero. */
export function isBasisUncertain(state: RothBasisState): boolean {
  return state.stale || state.isSeeded || state.belowZero != null;
}

/** How much of one account's withdrawal this year came from each basis
 *  source vs. growth. Always sums to the withdrawal amount it was sliced
 *  from (conservation invariant). */
export type BasisDraw = {
  contributionDrawn: number;
  conversionDrawn: number;
  growthDrawn: number;
};

const ZERO_DRAW: BasisDraw = {
  contributionDrawn: 0,
  conversionDrawn: 0,
  growthDrawn: 0,
};

/** Seeds tracked basis from the "now" `rothBasisMeta`; `meta == null` (no
 *  `account_basis` row) seeds all zeros, grown by modeled contributions. */
export function initRothBasisState(
  meta: RothBasisMeta | null,
  projectionStartYear: number,
): RothBasisState {
  if (!meta) {
    return {
      contributionBasis: 0,
      conversionBasis: 0,
      sourceYear: null,
      isSeeded: false,
      stale: false,
    };
  }
  return {
    contributionBasis: meta.contributionBasis,
    conversionBasis: meta.conversionBasis,
    sourceYear: meta.year,
    isSeeded: meta.isSeeded,
    stale: meta.year < projectionStartYear,
    ...(meta.belowZero ? { belowZero: meta.belowZero } : {}),
  };
}

/** Adds one accumulation year's contribution to contribution basis. Must exclude
 *  employer match (never Roth basis). Never mutates `state`. */
export function accrueContributionBasis(
  state: RothBasisState,
  contributionThisYear: number,
): RothBasisState {
  if (contributionThisYear <= 0) return state;
  return {
    ...state,
    contributionBasis: roundToCents(
      state.contributionBasis + contributionThisYear,
    ),
  };
}

/** Adds a conversion to conversion basis. Never mutates `state`. */
export function addConversionBasis(
  state: RothBasisState,
  amount: number,
): RothBasisState {
  if (amount <= 0) return state;
  return {
    ...state,
    conversionBasis: roundToCents(state.conversionBasis + amount),
  };
}

/** Contribution and conversion basis together. */
export function trackedBasisOf(state: RothBasisState): number {
  return state.contributionBasis + state.conversionBasis;
}

/** The share of a `pro_rata` Roth draw that returns basis: basis over the balance just before
 *  the draw, at most 1; none from an empty balance. */
export function proRataBasisShare(basis: number, balance: number): number {
  return balance > 0 ? Math.min(1, basis / balance) : 0;
}

/**
 * Slices one withdrawal into contribution basis / conversion basis / growth by `rothOrderingRules`:
 * `basis_first` takes basis before growth, `pro_rata` its basis/balance ratio just before the
 * draw; contributions come out before conversions (IRC § 408A(d)(4)(B); Notice 2010-84
 * Q&A-13). Never mutates `input.state`.
 */
export function drawFromBasis(input: {
  state: RothBasisState;
  orderingRule: "basis_first" | "pro_rata";
  balanceBeforeWithdrawal: number;
  withdrawal: number;
}): BasisDraw {
  const { state, orderingRule, balanceBeforeWithdrawal, withdrawal } = input;
  if (withdrawal <= 0) return ZERO_DRAW;
  const basisOut =
    orderingRule === "basis_first"
      ? withdrawal
      : withdrawal *
        proRataBasisShare(trackedBasisOf(state), balanceBeforeWithdrawal);
  const contribution = Math.min(basisOut, state.contributionBasis);
  const contributionDrawn = roundToCents(contribution);
  const conversionDrawn = roundToCents(
    Math.min(basisOut - contribution, state.conversionBasis),
  );
  const growthDrawn = roundToCents(
    withdrawal - contributionDrawn - conversionDrawn,
  );
  return { contributionDrawn, conversionDrawn, growthDrawn };
}

/** Applies a `BasisDraw`, decrementing the running totals, floored at 0 against
 *  rounding residue. Never mutates `state`. */
export function applyBasisDraw(
  state: RothBasisState,
  draw: BasisDraw,
): RothBasisState {
  const left = (basis: number, drawn: number) =>
    Math.max(0, roundToCents(basis - drawn));
  return {
    ...state,
    contributionBasis: left(state.contributionBasis, draw.contributionDrawn),
    conversionBasis: left(state.conversionBasis, draw.conversionDrawn),
  };
}

/** Caps basis at the balance after market losses, contribution then conversion (the
 *  order `early-access.ts` uses), so tracked state and the predicates agree;
 *  `balance === 0` clamps both to 0. */
export function clampBasisToBalance(
  state: RothBasisState,
  balance: number,
): RothBasisState {
  if (trackedBasisOf(state) <= balance) return state;
  const contributionBasis = Math.max(
    0,
    Math.min(state.contributionBasis, balance),
  );
  return {
    ...state,
    contributionBasis: roundToCents(contributionBasis),
    conversionBasis: roundToCents(
      Math.max(0, Math.min(state.conversionBasis, balance - contributionBasis)),
    ),
  };
}
