/**
 * Whether this install still needs its first admin: the one answer for
 * `settings.getFirstRunState`, the /login page and `settings.createLocalAdmin`'s guard.
 */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { log } from "@/lib/logger";
import { oidcConfigured } from "@/server/auth-mode";
import type { Db, DbOrTx } from "@/lib/db";
import { mergeSettingAtomically, upsertSetting } from "@/server/data/settings";
import { ensureSetupCode } from "@/server/data/setup-code";
import { SK_ONBOARDING_COMPLETED } from "@/lib/constants/settings-keys";
import { onboardingClosesGate } from "@/lib/db/onboarding-gate";

/** The stored `onboarding_completed`: true, false, or null when unset. */
async function onboardingFlag(db: DbOrTx): Promise<boolean | null> {
  const [row] = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, SK_ONBOARDING_COMPLETED));
  return row?.value === true ? true : row?.value === false ? false : null;
}

async function peopleExist(db: DbOrTx): Promise<boolean> {
  const rows = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .limit(1);
  return rows.length > 0;
}

/** Onboarding is complete once the wizard finished or a person exists. This isn't whether
 *  the gate is closed: with the flag false and people, it says done while firstRunState can
 *  keep the gate open. */
export async function onboardingWizardDone(db: DbOrTx): Promise<boolean> {
  return (await onboardingFlag(db)) === true || peopleExist(db);
}

export async function localAdminExists(db: DbOrTx): Promise<boolean> {
  const rows = await db
    .select({ id: schema.localAdmins.id })
    .from(schema.localAdmins)
    .limit(1);
  return rows.length > 0;
}

/** Whether someone can still sign in: a local admin exists, or Authentik is configured. */
async function signInRemains(db: DbOrTx): Promise<boolean> {
  return oidcConfigured() || localAdminExists(db);
}

/**
 * Needed while no local admin exists and onboarding isn't complete (OIDC-only installs
 * close it by onboarding). `onboarding_completed = false` keeps it open only until
 * Authentik is configured. Never in DEMO_ONLY.
 *
 * A yes also makes sure the server's log holds the setup code that admin needs. Doing it here
 * covers every way the gate can open.
 */
export async function firstRunState(
  db: DbOrTx,
): Promise<{ adminNeeded: boolean }> {
  // The read-only demo has no sign-in and never takes an admin.
  if (process.env.DEMO_ONLY === "true") return { adminNeeded: false };
  if (await localAdminExists(db)) return { adminNeeded: false };
  const flag = await onboardingFlag(db);
  if (flag === false && oidcConfigured()) return { adminNeeded: false };
  const people = flag === null && (await peopleExist(db));
  const adminNeeded = !onboardingClosesGate(flag, people);
  if (adminNeeded) ensureSetupCode();
  return { adminNeeded };
}

/** Adding a person completes onboarding: sets `onboarding_completed` true, so deleting every
 *  person keeps the gate closed. A stored false stays while nobody could sign in. */
export async function latchOnboardingFlag(tx: DbOrTx): Promise<void> {
  const canSignIn = await signInRemains(tx);
  await mergeSettingAtomically(
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- a transaction handle runs the one-step merge
    tx as Db,
    SK_ONBOARDING_COMPLETED,
    (stored) =>
      stored === true || (stored === false && !canSignIn) ? null : true,
  );
}

/**
 * After a reset, restore or import: close the first-admin gate when a way to sign in
 * remains (a local admin, or Authentik), else leave it open so the household isn't locked out.
 */
export async function settleFirstRunGate(
  db: DbOrTx,
  after: "reset" | "restore" | "import",
): Promise<void> {
  const canSignIn = await signInRemains(db);
  await upsertSetting(db, SK_ONBOARDING_COMPLETED, canSignIn);
  if (canSignIn) return;
  ensureSetupCode();
  log("warn", "first_admin_gate_open", {
    after,
    message:
      "No local admin and no Authentik configured: /login offers creating the first admin, with the setup code in this log.",
  });
}
