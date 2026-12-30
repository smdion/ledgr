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

/** The choice's figures from a payload built for the active Retirement
 *  Profile. With no payload (no primary person, or no settings for the
 *  profile) or no Retirement budget no projection runs, and the target covers
 *  Today's Budget, saying so. */
export function fiSpendingFromPayload(
  mode: FiSpendingMode,
  payload: Awaited<ReturnType<typeof buildEnginePayload>>,
): FiSpending {
  if (mode === "todays_budget") return TODAYS_BUDGET_SPENDING;
  if (!payload || payload.noRetirementBudget)
    return { mode: "todays_budget", noProjection: true };
  const spending = retirementBudgetSpending(
    payload.decumulationExpenses,
    buildSocialSecurityEntries(payload.perPersonSettings, payload.filingStatus),
  );
  const { issues } = payload.retirementBudget;
  const mark = socialSecurityMark(payload.perPersonSettings);
  return {
    ...spending,
    ...(issues.length > 0 && { budgetIssues: issues }),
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
  const payload = await buildEnginePayload(db, data, { asOf });
  return fiSpendingFromPayload(mode, payload);
}
