/** Who may use the versions routes: an admin. They run outside tRPC, so none of its
 *  middleware does: this is their gate, the same as `adminProcedure`'s. */
import type { Session } from "next-auth";
import { NextResponse } from "next/server";
import { devBypass } from "@/server/auth-mode";
import { isAdmin } from "@/lib/config/roles";

/** The admin calling a versions route (null: `next dev` skipping sign-in), or the response that
 *  refuses the caller: 401 signed out, 403 for a viewer. Each route refuses DEMO_ONLY itself
 *  first. `readSession` is the server's `auth`. */
export async function versionRouteCaller(
  readSession: () => Promise<Session | null>,
): Promise<{ session: Session | null } | Response> {
  // Only `next dev` with ALLOW_DEV_MODE skips sign-in (auth-mode.ts);
  // validateEnv() refuses it in production.
  const session = await readSession();
  if (devBypass() === "admin") return { session };
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdmin(session.user))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return { session };
}
