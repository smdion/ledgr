/** Who a restore or import test runs as. */

/** A local admin, who can name any group the Admin group. */
export const admin = {
  asAdmin: true,
  mayNameAdminGroup: () => true,
  user: "Admin",
};

/** An admin signed in through Authentik, in these groups at sign-in. */
export const adminInGroups = (...groups: string[]) => ({
  ...admin,
  mayNameAdminGroup: (group: string) => groups.includes(group),
});

/** Someone with the version permission who isn't an admin. */
export const notAdmin = {
  asAdmin: false,
  mayNameAdminGroup: () => false,
  user: "Viewer",
};
