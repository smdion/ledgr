/** Which profile of a kind a test household has active, written and read as the app stores it. */
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as sqliteSchema from "@/lib/db/schema-sqlite";

type TestDb = BetterSQLite3Database<typeof sqliteSchema>;

const TABLE = {
  contribution: sqliteSchema.contributionProfiles,
  salary: sqliteSchema.salaryProfiles,
  retirement: sqliteSchema.retirementProfiles,
} as const;

type Kind = keyof typeof TABLE;

/** Make a profile its kind's only active one; null leaves none active. A new database already has
 *  an active Contribution and Salary Profile. */
export function activateProfile(
  db: TestDb,
  kind: Kind,
  id: number | null,
): void {
  const table = TABLE[kind];
  db.update(table)
    .set({ isActive: false })
    .where(eq(table.isActive, true))
    .run();
  if (id === null) return;
  const made = db
    .update(table)
    .set({ isActive: true })
    .where(eq(table.id, id))
    .returning({ id: table.id })
    .get();
  if (!made) throw new Error(`no ${kind} profile ${id} to make active`);
}

/** The active profile's id; null when none of that kind is active. */
export function activeProfileIdOf(db: TestDb, kind: Kind): number | null {
  const table = TABLE[kind];
  const row = db
    .select({ id: table.id })
    .from(table)
    .where(eq(table.isActive, true))
    .get();
  return row?.id ?? null;
}
