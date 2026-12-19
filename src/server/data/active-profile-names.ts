/** Each kind's active profile by name, as the pages resolve it: null where
 *  none is active. The chat names them, so an answer says whose figures. */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { activeProfileId } from "./active-profile";
import { getActiveBudgetProfile } from "./budget-profiles";
import { resolveRetirementProfileId } from "./retirement-profiles";

type ActiveProfileNames = {
  retirement: string | null;
  salary: string | null;
  contribution: string | null;
  budget: string | null;
};

type NamedTable =
  | typeof schema.retirementProfiles
  | typeof schema.salaryProfiles
  | typeof schema.contributionProfiles;

async function nameOf(
  db: Db,
  table: NamedTable,
  id: number | null,
): Promise<string | null> {
  if (id === null) return null;
  const [row] = await db
    .select({ name: table.name })
    .from(table)
    .where(eq(table.id, id));
  return row?.name ?? null;
}

/** One read after another: a PostgreSQL client runs one query at a time. */
export async function activeProfileNames(db: Db): Promise<ActiveProfileNames> {
  const retirementId = await resolveRetirementProfileId(db);
  const salaryId = await activeProfileId(db, "salary");
  const contributionId = await activeProfileId(db, "contribution");
  return {
    retirement: await nameOf(db, schema.retirementProfiles, retirementId),
    salary: await nameOf(db, schema.salaryProfiles, salaryId),
    contribution: await nameOf(db, schema.contributionProfiles, contributionId),
    budget: (await getActiveBudgetProfile(db))?.name ?? null,
  };
}
