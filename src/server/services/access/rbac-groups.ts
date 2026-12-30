/**
 * Saves which Authentik group's members are admins. A mistyped one would lock every Authentik
 * admin out, so one can save only a group they are in.
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { Session } from "next-auth";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import {
  adminGroupRisk,
  DEFAULT_ADMIN_GROUP,
  RBAC_ADMIN_GROUP_KEY,
  readAdminGroup,
} from "@/lib/config/roles";
import { oidcConfigured } from "@/server/auth-mode";
import { lockForTransaction } from "@/server/data/lock-row";
import { listAppSettings, upsertSetting } from "@/server/data/settings";

const refused = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

/** A local admin can correct any name. Anyone else shows from their own sign-in that the
 *  group exists and lets them in. */
function requireSaverInGroup(user: Session["user"], group: string): void {
  const risk = adminGroupRisk(user.signedInBy, group);
  if (risk === "groups_unknown")
    throw refused(
      "Ledgr doesn't have your Authentik groups, so it can't check the Admin group. Sign out and in again. If this message stays, you are in too many groups to check: save as a local admin.",
    );
  if (risk === "not_in_group")
    throw refused(
      `You weren't in the Authentik group "${group}" when you signed in, so saving it as the Admin group could lock you out. Add yourself to it in Authentik, sign out and in again, then save.`,
    );
}

/** Save the Admin group; a blank name is the default, and the default isn't stored. Sign-in
 *  matches the name exactly, so the check does too. */
export function saveAdminGroup(
  db: Db,
  user: Session["user"],
  name: string,
): Promise<void> {
  return db.transaction(async (tx) => {
    await lockForTransaction(tx, "rbac-groups");
    const group = name || DEFAULT_ADMIN_GROUP;
    if (group !== readAdminGroup(await listAppSettings(tx)))
      requireSaverInGroup(user, group);
    if (group !== DEFAULT_ADMIN_GROUP)
      await upsertSetting(tx, RBAC_ADMIN_GROUP_KEY, group);
    else
      await tx
        .delete(schema.appSettings)
        .where(eq(schema.appSettings.key, RBAC_ADMIN_GROUP_KEY));
  });
}

/** Names the change log holds that are nobody: the import script, and `next dev`. */
const NOBODY = ["import-backup script", "dev"];

/**
 * Who has saved a change through Authentik, by name, for an admin to check against the Admin
 * group: an older version let some viewers edit. Never the admin asking or a local admin; empty
 * without Authentik, where everyone who signs in is an admin. Delete it with the bridge.
 */
export async function listPastEditors(
  db: Db,
  user: Session["user"],
): Promise<string[]> {
  if (!oidcConfigured()) return [];
  const [editors, localAdmins] = await Promise.all([
    db
      .selectDistinct({ name: schema.changeLog.changedBy })
      .from(schema.changeLog),
    db.select({ name: schema.localAdmins.name }).from(schema.localAdmins),
  ]);
  const known = new Set([
    ...NOBODY,
    user.name,
    user.email,
    ...localAdmins.map((a) => a.name),
  ]);
  return editors
    .map((e) => e.name)
    .filter((name) => !known.has(name))
    .sort((a, b) => a.localeCompare(b));
}
