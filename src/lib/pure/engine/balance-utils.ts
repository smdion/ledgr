/**
 * Balance Utilities — cloning, conversion, and dust cleanup.
 *
 * Shared helpers for working with AccountBalances and TaxBuckets.
 * Used by the orchestrator and multiple extraction modules.
 */
import type {
  TaxBuckets,
  AccountBalances,
} from "../accounts/account-balances.types";
import type { DecumulationSlot } from "./types/routing";
import { getAllCategories } from "../../config/account-types";
import {
  cloneBalance,
  getTotalBalance,
  setTraditional,
  setRoth,
  setBalance,
} from "../accounts/account-balance";
import { roundToCents } from "../../utils/math";
import { earlyWithdrawalPenaltyRate } from "@/lib/config/early-withdrawal-penalty-rate";
import type {
  EligibilityRecord,
  NonRetirementExclusion,
} from "@/lib/pure/accounts/eligibility";

/**
 * A balance in two scopes: every account (net worth), and retirement money (the aggregate minus
 * Portfolio-parented accounts, clamped at 0). Without individual accounts all of it is retirement.
 */
export function scopedBalances(
  balances: TaxBuckets,
  exclusion: NonRetirementExclusion | undefined,
): { allAccountsBalance: number; retirementBalance: number } {
  const allAccountsBalance = roundToCents(
    balances.preTax + balances.taxFree + balances.hsa + balances.afterTax,
  );
  return {
    allAccountsBalance,
    retirementBalance: Math.max(
      0,
      roundToCents(allAccountsBalance - (exclusion?.grandTotal ?? 0)),
    ),
  };
}

/** Deep-copy AccountBalances. */
export function cloneAccountBalances(a: AccountBalances): AccountBalances {
  // A plain loop: routing copies the balances several times in every projected year.
  const copy = {} as AccountBalances;
  for (const cat of getAllCategories()) copy[cat] = cloneBalance(a[cat]);
  return copy;
}

/**
 * The money routing may draw at penalties up to `rate`: per category, less what is locked at a
 * higher rate and less Portfolio-parented balances, one floor at 0 each. The two never overlap
 * (`computeWithdrawalEligibility` skips Portfolio accounts' exposure). Exposure may be omitted.
 */
export function subtractExcluded(
  balances: AccountBalances,
  exposure: EligibilityRecord | undefined,
  nonRetirement: NonRetirementExclusion,
  rate: number,
): AccountBalances {
  const result = cloneAccountBalances(balances);
  for (const cat of getAllCategories()) {
    const balance = result[cat];
    const locked =
      earlyWithdrawalPenaltyRate(cat) > rate ? exposure : undefined;
    if (balance.structure === "roth_traditional") {
      const tradExcl =
        (locked?.penaltyExposedTrad[cat] ?? 0) + nonRetirement.trad[cat];
      const rothExcl =
        (locked?.penaltyExposedRoth[cat] ?? 0) + nonRetirement.roth[cat];
      setTraditional(balance, Math.max(0, balance.traditional - tradExcl));
      setRoth(balance, Math.max(0, balance.roth - rothExcl));
    } else {
      const totalExcl =
        (locked?.penaltyExposedTotal[cat] ?? 0) + nonRetirement.total[cat];
      setBalance(balance, Math.max(0, getTotalBalance(balance) - totalExcl));
    }
  }
  return result;
}

/**
 * Replays a RouteResult's slots onto an `AccountBalances` clone (roth/traditional split or total,
 * as the waterfall router branches), floored at 0, so a second dispatch can chain off the first.
 * Categories with no slot stay untouched.
 */
export function applySlotsToBalances(
  balances: AccountBalances,
  slots: DecumulationSlot[],
): AccountBalances {
  const result = cloneAccountBalances(balances);
  const byCategory = new Map(slots.map((s) => [s.category, s]));
  for (const cat of getAllCategories()) {
    const slot = byCategory.get(cat);
    if (!slot || slot.withdrawal === 0) continue;
    const balance = result[cat];
    if (balance.structure === "roth_traditional") {
      setTraditional(
        balance,
        Math.max(0, balance.traditional - slot.traditionalWithdrawal),
      );
      setRoth(balance, Math.max(0, balance.roth - slot.rothWithdrawal));
    } else {
      setBalance(
        balance,
        Math.max(0, getTotalBalance(balance) - slot.withdrawal),
      );
    }
  }
  return result;
}
