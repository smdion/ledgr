import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { profileFiRate } from "@/lib/pure/net-worth/net-worth";

/** A Retirement Profile's FI rate, read by id (profileFiRate: none found reads the default). */
export async function loadProfileFiRate(
  db: DbOrTx,
  profileId: number | null,
): Promise<number> {
  const [profile] =
    profileId == null
      ? []
      : await db
          .select({ fiRate: schema.retirementProfiles.fiRate })
          .from(schema.retirementProfiles)
          .where(eq(schema.retirementProfiles.id, profileId));
  return profileFiRate(profile).rate;
}
