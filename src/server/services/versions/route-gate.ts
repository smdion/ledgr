/** Who may use the versions routes. They run outside tRPC, so none of its
 *  middleware does: this is their gate, the same as `versionProcedure`'s. */
import type { Session } from "next-auth";
import { NextResponse } from "next/server";
import { adminGroupRisk } from "@/lib/config/permissions";
import { devBypass } from "@/server/auth-mode";
import { userHasPermission } from "@/server/data/request-scope";

/** A caller the gate let through: an admin's call takes the whole backup, but for group
 *  names that could lock them out. */
export type VersionRouteCaller = {
  asAdmin: boolean;
  mayNameAdminGroup: (group: string) => boolean;
  session: Session | null;
};

/** The caller of a versions route, or the response that refuses it: 401
 *  signed out, 403 without `version`. Each route refuses DEMO_ONLY itself
 *  first. `readSession` is the server's `auth`. */
export async function versionRouteCaller(
  readSession: () => Promise<Session | null>,
): Promise<VersionRouteCaller | Response> {
  // Only `next dev` with ALLOW_DEV_MODE skips sign-in (auth-mode.ts);
  // validateEnv() refuses it in production.
  const allowDev = devBypass() === "admin";
  const session = await readSession();
  if (!allowDev && !session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!allowDev && !(session && userHasPermission(session.user, "version"))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return {
    asAdmin: allowDev || session?.user.role === "admin",
    mayNameAdminGroup: (group) =>
      allowDev || adminGroupRisk(session?.user.signedInBy, group) === null,
    session,
  };
}
