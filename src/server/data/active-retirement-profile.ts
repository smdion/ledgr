import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { pickActiveProfile } from "@/lib/pure/household/active-profile";
import type { Reads } from "@/server/data/request-scope";

/** Every Retirement Profile, by id. */
export const listRetirementProfiles = (db: DbOrTx) =>
  db
    .select()
    .from(schema.retirementProfiles)
    .orderBy(asc(schema.retirementProfiles.id));

/** The active Retirement Profile through the request's shared reads; null when none is active. */
export async function loadActiveRetirementProfile(reads: Pick<Reads, "load">) {
  return pickActiveProfile(await reads.load(listRetirementProfiles)) ?? null;
}
