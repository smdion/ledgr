/**
 * Whether this install still needs its first admin: the one answer for
 * `settings.getFirstRunState`, the /login page and `settings.createLocalAdmin`'s guard.
 */
import * as schema from "@/lib/db/schema";
import { oidcConfigured } from "@/server/auth-mode";
import type { DbOrTx } from "@/lib/db";
import { ensureSetupCode } from "@/server/data/setup-code";

/** First-time setup is finished once a person exists. */
export async function setupFinished(db: DbOrTx): Promise<boolean> {
  const rows = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .limit(1);
  return rows.length > 0;
}

async function localAdminExists(db: DbOrTx): Promise<boolean> {
  const rows = await db
    .select({ id: schema.localAdmins.id })
    .from(schema.localAdmins)
    .limit(1);
  return rows.length > 0;
}

/**
 * Needed while no local admin exists, unless Authentik signs people in to a finished setup.
 * Worked out from what is stored now, with nothing remembered: the setup code, which only the
 * server's log shows, is what keeps anyone else from taking the offer. Never in DEMO_ONLY.
 *
 * A yes also makes sure the log holds that code. Doing it here covers every way the offer can
 * come back.
 */
export async function firstRunState(
  db: DbOrTx,
): Promise<{ adminNeeded: boolean }> {
  // The read-only demo has no sign-in and never takes an admin.
  if (process.env.DEMO_ONLY === "true") return { adminNeeded: false };
  if (await localAdminExists(db)) return { adminNeeded: false };
  if (oidcConfigured() && (await setupFinished(db)))
    return { adminNeeded: false };
  ensureSetupCode();
  return { adminNeeded: true };
}
