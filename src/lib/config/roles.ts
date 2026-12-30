/** The two roles: an admin edits, a viewer looks. */
export type Role = "admin" | "viewer";

/** The one check behind every edit, on the server and on screen. */
export function isAdmin(user: { role: Role }): boolean {
  return user.role === "admin";
}
