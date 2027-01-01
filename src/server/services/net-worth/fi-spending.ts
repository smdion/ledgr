/**
 * The FI target's spending (HH-26): the active Retirement Profile's choice
 * and, for its Retirement budget, the budget and Social Security a projection
 * payload reads, so a target and its projection spend the same budget.
 */
import type { Db } from "@/lib/db";
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import {
  TODAYS_BUDGET_SPENDING,
  retirementBudgetSpending,
  type FiSpending,
} from "@/lib/pure/net-worth/fi-target";
import { buildSocialSecurityEntries } from "@/lib/pure/retirement/social-security-entries";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { pickActiveProfile } from "@/lib/pure/household/active-profile";
import { refuseStoredProblems } from "@/server/services/stored-values/refusal";
import { spendingProblems } from "@/server/services/stored-values/retirement-problems";

/** The choice's figures from a payload built for the active Retirement
 *  Profile. With no payload (no primary person, or no settings for the
 *  profile) or no Retirement budget no projection runs, and the target covers
 *  Today's Budget, saying so. */
export function fiSpendingFromPayload(
  mode: FiSpendingMode,
  payload: Awaited<ReturnType<typeof buildEnginePayload>>,
): FiSpending {
  if (mode === "todays_budget") return TODAYS_BUDGET_SPENDING;
  if (!payload || payload.plan.noRetirementBudget)
    return { mode: "todays_budget", noProjection: true };
  const { perPersonSettings } = payload.household;
  const { decumulationExpenses, filingStatus } = payload.plan;
  const spending = retirementBudgetSpending(
    decumulationExpenses,
    buildSocialSecurityEntries(perPersonSettings, filingStatus),
  );
  const mark = socialSecurityMark(perPersonSettings);
  return {
    ...spending,
    ...(mark !== null && { socialSecurityMark: mark }),
  };
}

/** A choice's figures for a reader with no payload of its own: Today's
 *  Budget reads nothing more; a Retirement budget builds the active profiles' payload. */
export async function fiSpendingOf(
  db: Db,
  asOf: Date,
  mode: FiSpendingMode,
): Promise<FiSpending> {
  if (mode === "todays_budget") return TODAYS_BUDGET_SPENDING;
  const data = await fetchRetirementData(db);
  // Only what the target reads of the plan, so another setting never stops Net Worth.
  refuseStoredProblems(spendingProblems(pickActiveProfile(data.retProfiles)));
  const payload = await buildEnginePayload(db, data, { asOf });
  return fiSpendingFromPayload(mode, payload);
}
