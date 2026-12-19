/**
 * Saves which Authentik group grants what. A mistyped admin group would lock
 * every Authentik admin out, so one can save only an admin group they are in.
 */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import type { Session } from "next-auth";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import {
  DEFAULT_ADMIN_GROUP,
  DEFAULT_PERMISSION_GROUPS,
  permissionGroupKey,
  RBAC_ADMIN_GROUP_KEY,
  readGroupMapping,
  type Permission,
} from "@/lib/config/permissions";
import { lockForTransaction } from "@/server/data/lock-row";
import { upsertSetting } from "@/server/data/settings";

const refused = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

/** A local admin signs in without groups, so can correct any name. Anyone else shows
 *  from their own sign-in that the group exists and lets them in. */
function requireSaverInGroup(user: Session["user"], group: string): void {
  if (user.signedInBy === "local") return;
  const groups = user.signedInBy?.authentikGroups;
  if (!groups)
    throw refused(
      "Ledgr doesn't have your Authentik groups, so it can't check the Admin group. Sign out and in again. If this message stays, you are in too many groups to check: save as a local admin.",
    );
  if (!groups.includes(group))
    throw refused(
      `You weren't in the Authentik group "${group}" when you signed in, so saving it as the Admin group could lock you out. Add yourself to it in Authentik, sign out and in again, then save.`,
    );
}

/** Save the group names, all or none; a blank name is the default, and a
 *  default isn't stored. Sign-in matches names exactly, so the check does too. */
export function saveGroupMapping(
  db: Db,
  user: Session["user"],
  input: { adminGroup: string; groups: Partial<Record<Permission, string>> },
): Promise<void> {
  return db.transaction(async (tx) => {
    await lockForTransaction(tx, "rbac-groups");
    const current = readGroupMapping(
      await tx.select().from(schema.appSettings),
    );
    const adminGroup = input.adminGroup || DEFAULT_ADMIN_GROUP;
    if (adminGroup !== current.adminGroup)
      requireSaverInGroup(user, adminGroup);

    const names = current.permissions.map(({ permission, group }) => {
      const defaultGroup = DEFAULT_PERMISSION_GROUPS[permission];
      const sent = input.groups[permission];
      return {
        key: permissionGroupKey(permission),
        group: sent === undefined ? group : sent || defaultGroup,
        defaultGroup,
      };
    });
    if (names.some(({ group }) => group === adminGroup))
      throw refused(
        `"${adminGroup}" is the Admin group, so a permission can't use it too: everyone in it would be an admin.`,
      );

    names.push({
      key: RBAC_ADMIN_GROUP_KEY,
      group: adminGroup,
      defaultGroup: DEFAULT_ADMIN_GROUP,
    });
    for (const { key, group, defaultGroup } of names)
      if (group !== defaultGroup) await upsertSetting(tx, key, group);
      else
        await tx
          .delete(schema.appSettings)
          .where(eq(schema.appSettings.key, key));
  });
}
