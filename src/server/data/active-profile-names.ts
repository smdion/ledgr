/** Each kind's active profile by name: null where none is active. The chat
 *  names them, so an answer says whose figures. */
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { PlanProfileKind } from "@/lib/config/plans";
import { PROFILE_TABLE } from "./active-profile";

type ActiveProfileNames = Record<PlanProfileKind, string | null>;

async function activeName(
  db: Db,
  kind: PlanProfileKind,
): Promise<string | null> {
  const table = PROFILE_TABLE[kind];
  const [row] = await db
    .select({ name: table.name })
    .from(table)
    .where(eq(table.isActive, true));
  return row?.name ?? null;
}

/** One read after another: a PostgreSQL client runs one query at a time. */
export async function activeProfileNames(db: Db): Promise<ActiveProfileNames> {
  return {
    retirement: await activeName(db, "retirement"),
    salary: await activeName(db, "salary"),
    contribution: await activeName(db, "contribution"),
    budget: await activeName(db, "budget"),
  };
}
