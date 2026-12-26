/**
 * Shared inputs for the withdrawal-routing tests: the shipped LTCG brackets,
 * a slot lookup, and the two eligibility records the routeForMode cases
 * route against (a locked 401k, and a 401k whose penalty is allowed).
 */
import type { AccountBalances } from "@/lib/pure/accounts/account-balances.types";
import type { EligibilityRecord } from "@/lib/pure/accounts/eligibility";
import { shippedTaxTables } from "../../helpers/tax-data";

/** Read only with a filing status; these tests mostly route without one. */
export const LTCG = shippedTaxTables().ltcgBrackets;

export function slotFor<T extends { category: string }>(
  slots: T[],
  cat: string,
) {
  return slots.find((s) => s.category === cat);
}

/** Balances with the 401k entirely locked (Rule-of-55/59½ not yet met) and
 *  brokerage fully eligible — the plan's own canonical motivating scenario
 *  (retire early, everything in a locked Traditional 401k). */
export function lockedBalances(overrides: Partial<AccountBalances> = {}): {
  balances: AccountBalances;
  eligibility: EligibilityRecord;
} {
  const balances: AccountBalances = {
    "401k": { structure: "roth_traditional", traditional: 100000, roth: 0 },
    "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
    ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
    hsa: { structure: "single_bucket", balance: 0 },
    brokerage: { structure: "basis_tracking", balance: 60000, basis: 30000 },
    ...overrides,
  };
  const penaltyExposedTrad = {
    "401k": 100000,
    "403b": 0,
    ira: 0,
    hsa: 0,
    brokerage: 0,
  };
  const penaltyExposedRoth = {
    "401k": 0,
    "403b": 0,
    ira: 0,
    hsa: 0,
    brokerage: 0,
  };
  const penaltyExposedTotal = {
    "401k": 100000,
    "403b": 0,
    ira: 0,
    hsa: 0,
    brokerage: 0,
  };
  const eligibility: EligibilityRecord = {
    byKey: new Map(),
    totalPenaltyExposed: 100000,
    penaltyExposedTrad,
    penaltyExposedRoth,
    penaltyExposedTotal,
    // No account has the penalty-allowance override in this fixture, so "still excluded"
    // is identical to the plain aggregates above.
    penaltyExposedTradStillExcluded: penaltyExposedTrad,
    penaltyExposedRothStillExcluded: penaltyExposedRoth,
    penaltyExposedTotalStillExcluded: penaltyExposedTotal,
    totalPenaltyExposedStillExcluded: 100000,
    reachableByCategory: {}, // no reachability cap
  };
  return { balances, eligibility };
}

/** An eligibility record with 401k penalty-exposed but ALLOWED —
 *  `penaltyExposedTrad`/`Total` show the real exposure, but the
 *  `...StillExcluded` variant is zero, exactly like the real
 *  `computeWithdrawalEligibility` output for an account with
 *  `allowPenalizedWithdrawals: true`. */
export function allowedAccountEligibility(): EligibilityRecord {
  const penaltyExposedTrad = {
    "401k": 100000,
    "403b": 0,
    ira: 0,
    hsa: 0,
    brokerage: 0,
  };
  const zero = { "401k": 0, "403b": 0, ira: 0, hsa: 0, brokerage: 0 };
  return {
    byKey: new Map(),
    totalPenaltyExposed: 100000,
    penaltyExposedTrad,
    penaltyExposedRoth: { ...zero },
    penaltyExposedTotal: { ...penaltyExposedTrad },
    // With the allowance on, nothing is "still excluded" — the whole 401k exposure
    // is allowed, so subtractExcluded (the OLD single-pass path) would
    // never have held any of it back at all.
    penaltyExposedTradStillExcluded: { ...zero },
    penaltyExposedRothStillExcluded: { ...zero },
    penaltyExposedTotalStillExcluded: { ...zero },
    totalPenaltyExposedStillExcluded: 0,
    reachableByCategory: {}, // no reachability cap
  };
}
