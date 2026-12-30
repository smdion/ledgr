/**
 * The two roles: an admin edits, a viewer looks. A local admin is always an admin; whoever signs
 * in through Authentik is one while in the Admin group. Shared by the server and the client.
 */
export type Role = "admin" | "viewer";

/** The one check behind every edit, on the server and on screen. */
export function isAdmin(user: { role: Role }): boolean {
  return user.role === "admin";
}

export const RBAC_ADMIN_GROUP_KEY = "rbac_admin_group";
/** Older versions' group for each permission. Nothing reads them; delete them with the bridge. */
const OLD_PERMISSION_GROUP_PREFIX = "rbac_group_";

/** An app_settings key that says, or once said, which Authentik group grants access. */
export function isAccessSettingKey(key: unknown): boolean {
  return (
    typeof key === "string" &&
    (key === RBAC_ADMIN_GROUP_KEY ||
      key.startsWith(OLD_PERMISSION_GROUP_PREFIX))
  );
}

/** The Authentik group whose members are admins, until a setting names another. */
export const DEFAULT_ADMIN_GROUP = "ledgr-admin";

/** The Admin group the settings rows hold, else the default. */
export function readAdminGroup(
  rows: readonly { key: string; value: unknown }[],
): string {
  const stored = rows.find((row) => row.key === RBAC_ADMIN_GROUP_KEY)?.value;
  return (typeof stored === "string" && stored) || DEFAULT_ADMIN_GROUP;
}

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
