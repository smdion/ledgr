/**
 * Plans: a named set of profiles, one per kind, with no values of its own. Applying one makes its
 * profiles active; the Plan in use is derived, never stored (the last applied is remembered only
 * so the header can offer "Update ‹Plan›").
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { SK_LAST_APPLIED_PLAN_ID } from "@/lib/constants/settings-keys";
import {
  PLAN_PROFILE_COLUMN,
  PLAN_PROFILE_KINDS,
  PLAN_PROFILE_KIND_LABELS,
  type PlanProfileIds,
  type PlanProfileKind,
} from "@/lib/config/plans";
import {
  planChanges,
  planInUseMessage,
  planProfileIds,
} from "@/lib/pure/household/plans";
import type { Db, DbOrTx } from "@/lib/db";
import { upsertSetting } from "@/server/data/settings";
import { writtenRow } from "@/server/data/written-row";
import { writeStamp } from "@/lib/utils/clock";
import {
  PROFILE_TABLE,
  activeProfileId,
  makeActive,
} from "@/server/data/active-profile";

/** A Plan save's checks: its name is free (`exceptId`: the Plan saved), and each profile
 *  it names exists. A Plan never stores a profile that's gone. */
async function assertPlanSave(
  db: DbOrTx,
  plan: PlanChange,
  exceptId?: number,
): Promise<void> {
  if (plan.name !== undefined) {
    const [clash] = await db
      .select({ id: schema.scenarios.id })
      .from(schema.scenarios)
      .where(eq(schema.scenarios.name, plan.name));
    if (clash && clash.id !== exceptId)
      throw new TRPCError({
        code: "CONFLICT",
        message: `A Plan named "${plan.name}" already exists.`,
      });
  }
  for (const kind of PLAN_PROFILE_KINDS) {
    const id = plan[PLAN_PROFILE_COLUMN[kind]];
    if (id === undefined) continue;
    const table = PROFILE_TABLE[kind];
    const [row] = await db
      .select({ id: table.id })
      .from(table)
      .where(eq(table.id, id));
    if (!row)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `The ${PLAN_PROFILE_KIND_LABELS[kind]} profile this Plan names doesn't exist. Pick one, then save the Plan again.`,
      });
  }
}

type PlanColumn = (typeof PLAN_PROFILE_COLUMN)[PlanProfileKind];
type PlanChange = {
  name?: string;
  description?: string | null;
} & Partial<Record<PlanColumn, number>>;

/** Saves a set of profiles as a Plan; returns its row. */
export function createPlan(db: Db, plan: PlanChange & { name: string }) {
  return db.transaction(async (tx) => {
    await assertPlanSave(tx, plan);
    return tx
      .insert(schema.scenarios)
      .values(plan)
      .returning()
      .then(writtenRow("Plan"));
  });
}

/** Renames a Plan or changes which profiles it holds; returns its row. */
export function updatePlan(db: Db, id: number, change: PlanChange) {
  return db.transaction(async (tx) => {
    await assertPlanSave(tx, change, id);
    return tx
      .update(schema.scenarios)
      .set({ ...change, updatedAt: writeStamp() })
      .where(eq(schema.scenarios.id, id))
      .returning()
      .then(writtenRow("Plan"));
  });
}

/**
 * Refuse to delete a profile any Plan uses. The Plan columns are
 * `ON DELETE set null`, so without this a delete would silently empty that
 * slot of every Plan using it.
 */
export async function assertNoPlanUses(
  db: DbOrTx,
  kind: PlanProfileKind,
  profileId: number,
): Promise<void> {
  const plans = await db
    .select({ name: schema.scenarios.name })
    .from(schema.scenarios)
    .where(eq(schema.scenarios[PLAN_PROFILE_COLUMN[kind]], profileId));
  if (plans.length === 0) return;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: planInUseMessage(
      kind,
      plans.map((p) => p.name),
    ),
  });
}

/** The active profile of each kind. */
async function readActiveProfileIds(db: Db): Promise<PlanProfileIds> {
  const [salary, contribution, budget, retirement] = await Promise.all([
    activeProfileId(db, "salary"),
    activeProfileId(db, "contribution"),
    activeProfileId(db, "budget"),
    activeProfileId(db, "retirement"),
  ]);
  return { salary, contribution, budget, retirement };
}

/**
 * Make a Plan's profiles active in one transaction. Only kinds that would change are written
 * (an empty slot is left alone).
 */
export async function applyPlan(db: Db, planId: number): Promise<void> {
  const [plan] = await db
    .select()
    .from(schema.scenarios)
    .where(eq(schema.scenarios.id, planId));
  if (!plan)
    throw new TRPCError({ code: "NOT_FOUND", message: "Plan not found" });

  const targets = planChanges(
    planProfileIds(plan),
    await readActiveProfileIds(db),
  );

  await db.transaction(async (tx) => {
    for (const { kind, id } of targets) {
      const table = PROFILE_TABLE[kind];
      const [exists] = await tx
        .select({ id: table.id })
        .from(table)
        .where(eq(table.id, id));
      if (!exists)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `This Plan's ${PLAN_PROFILE_KIND_LABELS[kind]} profile no longer exists.`,
        });
      await makeActive(tx, kind, id);
    }
    await upsertSetting(tx, SK_LAST_APPLIED_PLAN_ID, plan.id);
  });
}
