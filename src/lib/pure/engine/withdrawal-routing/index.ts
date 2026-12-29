/** Withdrawal routing: routeForMode draws each year's withdrawal, open money first, through its
 *  mode (waterfall.ts, percentage.ts, bracket-filling.ts). Every router receives
 *  ResolvedDecumulationConfig, never raw overrides. */
import type { DecumulationSlot } from "../types/routing";
import type { ResolvedDecumulationConfig } from "../types/decumulation";
import type { AccountBalances } from "../../accounts/account-balances.types";
import type { AccountCategory } from "../../../config/account-types";
import {
  getAccountTypeConfig,
  getAllCategories,
} from "../../../config/account-types";
import { earlyWithdrawalPenaltyRate } from "@/lib/config/early-withdrawal-penalty-rate";
import { roundToCents } from "../../../utils/math";
import { subtractExcluded, applySlotsToBalances } from "../balance-utils";
import type {
  EligibilityRecord,
  NonRetirementExclusion,
} from "@/lib/pure/accounts/eligibility";
import { routeWithdrawalsWaterfall } from "./waterfall";
import { routeWithdrawalsPercentage } from "./percentage";
import { capsLeftAfter, pastTargetWarning } from "./caps";
import { bracketRoomFor } from "./bracket-room";
import { bracketInfoAfter } from "./bracket-info-after";
import { routeWithdrawalsBracketFilling } from "./bracket-filling";
import type { RouteBracketInfo, RouteResult } from "./types";
import { applyRothBracketOverlay } from "./roth-bracket-overlay";
import { warningsAcrossPasses, withoutUnmetWarning } from "./pass-warnings";

/**
 * One dispatch to the mode config.withdrawalRoutingMode selects. Mode functions
 * never mutate `balances`; `routeForMode` gates eligibility by what it passes in.
 */
function dispatchOnce(
  targetWithdrawal: number,
  config: ResolvedDecumulationConfig,
  balances: AccountBalances,
  bracketInfo: RouteBracketInfo,
): RouteResult {
  if (config.withdrawalRoutingMode === "bracket_filling") {
    return routeWithdrawalsBracketFilling(
      targetWithdrawal,
      config,
      balances,
      bracketInfo,
    );
  }
  if (config.withdrawalRoutingMode === "percentage") {
    return routeWithdrawalsPercentage(
      targetWithdrawal,
      config,
      balances,
      bracketInfo.hsaTaxed,
    );
  }
  // Waterfall mode — apply Roth bracket optimization overlay if configured.
  const routeConfig = applyRothBracketOverlay(config, bracketInfo);
  let result = routeWithdrawalsWaterfall(
    targetWithdrawal,
    routeConfig,
    balances,
    bracketInfo.hsaTaxed,
  );
  // The target is a preference, not a limit: with every other account done,
  // what the target held back pays the rest, in the household's order and caps.
  if (routeConfig !== config && (result.unmetNeed ?? 0) > 0) {
    const beyond = routeWithdrawalsWaterfall(
      result.unmetNeed!,
      capsLeftAfter(config, result.slots),
      applySlotsToBalances(balances, result.slots),
      bracketInfo.hsaTaxed,
    );
    const funded = roundToCents(result.unmetNeed! - (beyond.unmetNeed ?? 0));
    result = {
      slots: mergeDecumulationSlots(result.slots, beyond.slots),
      warnings: [
        ...withoutUnmetWarning(result.warnings),
        ...beyond.warnings,
        ...(funded > 0 ? [pastTargetWarning(funded)] : []),
      ],
      unmetNeed: beyond.unmetNeed,
    };
  }
  // The overlay caps waterfall withdrawals at the same bracket ceiling, so report
  // it as `bracketRoom` too. `routeConfig !== config` iff the overlay applied,
  // which happens only when this figure is finite.
  if (routeConfig !== config) {
    result.bracketRoom = bracketRoomFor(bracketInfo);
  }
  return result;
}

/**
 * Sums two passes' slots per category (the later pass draws only the residual,
 * so they never overlap); a category in one array only carries through.
 * `remainingNeed` is the later pass's, the final figure.
 */
export function mergeDecumulationSlots(
  pass1: DecumulationSlot[],
  pass2: DecumulationSlot[],
): DecumulationSlot[] {
  const byCategory = new Map<AccountCategory, DecumulationSlot>(
    pass1.map((s) => [s.category, s]),
  );
  for (const s2 of pass2) {
    const s1 = byCategory.get(s2.category);
    if (!s1) {
      byCategory.set(s2.category, s2);
      continue;
    }
    byCategory.set(s2.category, {
      category: s2.category,
      withdrawal: roundToCents(s1.withdrawal + s2.withdrawal),
      rothWithdrawal: roundToCents(s1.rothWithdrawal + s2.rothWithdrawal),
      traditionalWithdrawal: roundToCents(
        s1.traditionalWithdrawal + s2.traditionalWithdrawal,
      ),
      cappedByAccount: s1.cappedByAccount || s2.cappedByAccount,
      cappedByTaxType: s1.cappedByTaxType || s2.cappedByTaxType,
      remainingNeed: s2.remainingNeed,
    });
  }
  return Array.from(byCategory.values());
}

/** The penalty rates this year's locked money carries, lowest first. */
function lockedRates(exposure: EligibilityRecord | undefined): number[] {
  if (!exposure || exposure.totalPenaltyExposed <= 0) return [];
  const rates = getAllCategories()
    .filter((c) => exposure.penaltyExposedTotal[c] > 0)
    .map(earlyWithdrawalPenaltyRate);
  return Array.from(new Set(rates)).sort((a, b) => a - b);
}

/** Whether the pass at `rate` draws locked HSA money. Its open money is gone by then, so the
 *  pass's whole HSA draw is what the law taxes as a non-medical one (IRC § 223(f)(2)). */
function drawsLockedHsa(rate: number, exposure: EligibilityRecord): boolean {
  return getAllCategories().some(
    (c) =>
      getAccountTypeConfig(c).balanceStructure === "single_bucket" &&
      exposure.penaltyExposedTotal[c] > 0 &&
      earlyWithdrawalPenaltyRate(c) <= rate,
  );
}

/** A pass's result with a later one's, which drew only what the first left unmet. The bracket
 *  room and the free sources' capacity are the year's before any draw: the first pass's. */
function withLaterPass(first: RouteResult, later: RouteResult): RouteResult {
  return {
    ...first,
    slots: mergeDecumulationSlots(first.slots, later.slots),
    warnings: warningsAcrossPasses(first.warnings, later.warnings),
    unmetNeed: later.unmetNeed,
    ...(first.tierBreakdown || later.tierBreakdown
      ? {
          tierBreakdown: [
            ...(first.tierBreakdown ?? []),
            ...(later.tierBreakdown ?? []),
          ],
        }
      : {}),
  };
}

/**
 * The single routing entry for every year that draws and for the solver's estimate: open money
 * first, by the household's mode; what it can't cover comes from locked money, the lowest
 * penalty first (10%, then an HSA's 20%). Unmet need is then what nothing could cover, a yearly
 * cap held back, or Portfolio money left out (`nonRetirementShortfall`).
 */
export function routeForMode(
  targetWithdrawal: number,
  config: ResolvedDecumulationConfig,
  balances: AccountBalances,
  bracketInfo: RouteBracketInfo,
  exposure: EligibilityRecord | undefined,
  nonRetirement: NonRetirementExclusion,
): RouteResult {
  /** The money a pass may draw: all but what is locked at a rate above `rate`. */
  const drawableAt = (rate: number) =>
    subtractExcluded(balances, exposure, nonRetirement, rate);

  let result = dispatchOnce(
    targetWithdrawal,
    config,
    drawableAt(0),
    bracketInfo,
  );
  for (const rate of lockedRates(exposure)) {
    const { unmetNeed, slots } = result;
    if (unmetNeed === undefined || unmetNeed <= 0) break;
    result = withLaterPass(
      result,
      dispatchOnce(
        unmetNeed,
        capsLeftAfter(config, slots),
        applySlotsToBalances(drawableAt(rate), slots),
        {
          ...bracketInfoAfter(bracketInfo, slots),
          hsaTaxed: exposure !== undefined && drawsLockedHsa(rate, exposure),
        },
      ),
    );
  }

  const { unmetNeed } = result;
  if (unmetNeed === undefined || unmetNeed <= 0) return result;
  if (nonRetirement.grandTotal === 0) return result;
  return {
    ...result,
    nonRetirementShortfall: roundToCents(
      Math.min(unmetNeed, nonRetirement.grandTotal),
    ),
  };
}
