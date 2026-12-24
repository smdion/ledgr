/**
 * The permission keys a viewer can be granted (admins hold all). Shared by
 * the server (auth group mapping, tRPC gates) and the client (`hasPermission`),
 * so a new permission is one entry here.
 */

export const PERMISSIONS = [
  "scenario",
  "portfolio",
  "performance",
  "budget",
  "savings",
  "brokerage",
  "version",
  "contributionProfile",
  "sync",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** The gate on a procedure: the admin role, or one permission (admins hold all). */
export type StepGate = "admin" | Permission;

/** app_settings key prefix for RBAC group overrides. */
const RBAC_SETTINGS_PREFIX = "rbac_group_";
export const RBAC_ADMIN_GROUP_KEY = "rbac_admin_group";
export const permissionGroupKey = (permission: Permission) =>
  `${RBAC_SETTINGS_PREFIX}${permission}`;

/** An app_settings key that grants access: the Authentik group mapping. */
export function isAccessSettingKey(key: unknown): boolean {
  return (
    typeof key === "string" &&
    (key === RBAC_ADMIN_GROUP_KEY || key.startsWith(RBAC_SETTINGS_PREFIX))
  );
}

/** The Authentik group that grants each, until a setting names another. */
export const DEFAULT_ADMIN_GROUP = "ledgr-admin";
export const DEFAULT_PERMISSION_GROUPS: Record<Permission, string> = {
  scenario: "ledgr-scenario",
  portfolio: "ledgr-portfolio",
  performance: "ledgr-performance",
  budget: "ledgr-budget",
  savings: "ledgr-savings",
  brokerage: "ledgr-brokerage",
  version: "ledgr-version",
  contributionProfile: "ledgr-contribution-profile",
  sync: "ledgr-sync",
};

/** How a session signed in. An Authentik admin's groups are as sent at sign-in; null when the
 *  token holds none. */
export type SignedInBy = "local" | { authentikGroups: string[] | null };

/** Why naming `group` the Admin group could lock out whoever signed in this way; null when it
 *  can't. A local admin signs in without groups; `undefined` is not known, so allows nothing. */
export function adminGroupRisk(
  signedInBy: SignedInBy | undefined,
  group: string,
): "groups_unknown" | "not_in_group" | null {
  if (signedInBy === "local") return null;
  const groups = signedInBy?.authentikGroups;
  if (!groups) return "groups_unknown";
  return groups.includes(group) ? null : "not_in_group";
}

/** The group mapping the settings rows hold: each stored name, else its default. */
export function readGroupMapping(
  rows: readonly { key: string; value: unknown }[],
) {
  const stored = new Map(rows.map((row) => [row.key, row.value]));
  const read = (key: string, defaultGroup: string) => {
    const value = stored.get(key);
    const isCustom = typeof value === "string";
    return { group: (isCustom && value) || defaultGroup, isCustom };
  };
  const admin = read(RBAC_ADMIN_GROUP_KEY, DEFAULT_ADMIN_GROUP);
  return {
    adminGroup: admin.group,
    isAdminCustom: admin.isCustom,
    permissions: PERMISSIONS.map((permission) => ({
      permission,
      ...read(
        permissionGroupKey(permission),
        DEFAULT_PERMISSION_GROUPS[permission],
      ),
    })),
  };
}
