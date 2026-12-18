/**
 * The FI target's spending (HH-26): the active Retirement Profile's choice
 * and, for its Retirement budget, the budget and Social Security a projection
 * payload reads, so a target and its projection spend the same budget.
 */
import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import { activeFiSpendingMode } from "@/lib/pure/net-worth/fi-basis";
import {
  TODAYS_BUDGET_SPENDING,
  retirementBudgetSpending,
  type FiSpending,
} from "@/lib/pure/net-worth/fi-target";
import { buildSocialSecurityEntries } from "@/lib/pure/retirement/social-security-entries";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";

/** The active Retirement Profile's "FI target spending" choice. */
export async function loadFiSpendingMode(ctx: {
  db: Db;
}): Promise<FiSpendingMode> {
  const [appSettings, profiles] = await Promise.all([
    ctx.db.select().from(schema.appSettings),
    ctx.db
      .select()
      .from(schema.retirementProfiles)
      .orderBy(asc(schema.retirementProfiles.id)),
  ]);
  return activeFiSpendingMode(appSettings, profiles);
}

/** The choice's figures from a payload built for the active Retirement
 *  Profile. With no payload (no primary person, or no settings for the
 *  profile) no projection runs, and the target covers Today's Budget, saying so. */
export function fiSpendingFromPayload(
  mode: FiSpendingMode,
  payload: Awaited<ReturnType<typeof buildEnginePayload>>,
): FiSpending {
  if (mode === "todays_budget") return TODAYS_BUDGET_SPENDING;
  if (!payload) return { mode: "todays_budget", noProjection: true };
  const spending = retirementBudgetSpending(
    payload.decumulationExpenses,
    buildSocialSecurityEntries(payload.perPersonSettings, payload.filingStatus),
  );
  const { issues } = payload.retirementBudget;
  return issues.length > 0 ? { ...spending, budgetIssues: issues } : spending;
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

/** The active choice's figures, read once for a reader outside the FI basis. */
export async function loadFiSpending(ctx: {
  db: Db;
  scope: { asOf: Date };
}): Promise<FiSpending> {
  return fiSpendingOf(ctx.db, ctx.scope.asOf, await loadFiSpendingMode(ctx));
}
