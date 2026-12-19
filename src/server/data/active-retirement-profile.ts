import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { resolveRetirementProfileIdFrom } from "@/lib/pure/household/retirement-profile";
import type { Reads } from "@/server/data/request-scope";

export const listAppSettings = (db: DbOrTx) =>
  db.select().from(schema.appSettings);
export const listRetirementProfiles = (db: DbOrTx) =>
  db
    .select()
    .from(schema.retirementProfiles)
    .orderBy(asc(schema.retirementProfiles.id));

/** The active Retirement Profile through the request's shared reads; null when none resolves. */
export async function loadActiveRetirementProfile(reads: Reads) {
  const [appSettings, profiles] = await Promise.all([
    reads.load(listAppSettings),
    reads.load(listRetirementProfiles),
  ]);
  const id = resolveRetirementProfileIdFrom(appSettings, profiles);
  return profiles.find((p) => p.id === id) ?? null;
}
