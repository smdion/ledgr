/** Demo router: lists the demo profiles and builds a visitor's chosen one, on a demo-only server. */
import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import { cookies } from "next/headers";
import {
  createTRPCRouter,
  expensiveRateLimitMiddleware,
  protectedProcedure,
} from "../trpc";
import { DEMO_COOKIE, getDemoProfileList } from "@/lib/demo";
import { DEMO_PROFILE_SLUGS } from "@/lib/demo/slugs";
import { isPostgres } from "@/lib/db/dialect";
import { buildDemoSchema } from "@/server/services/demo/demo-schema";

/** Refuse on a household install, before any demo is built: the demo has its own server.
 *  A session is enough there, because DEMO_ONLY gives every visitor the same one
 *  (RULES.md § Security 1 exception). */
function requireDemoServer(): void {
  if (process.env.DEMO_ONLY === "true") return;
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "This server has no demo.",
  });
}

export const demoRouter = createTRPCRouter({
  /** List available demo profiles. Demo-only servers. */
  listProfiles: protectedProcedure.query(() => {
    requireDemoServer();
    return { profiles: getDemoProfileList() };
  }),

  /** Activate a demo profile: build its shared schema unless today's is there, at most 5 a
   *  minute per visitor. Demo-only servers. */
  activateProfile: protectedProcedure
    .input(z.object({ slug: z.enum(DEMO_PROFILE_SLUGS) }))
    .use(expensiveRateLimitMiddleware)
    .mutation(async ({ ctx, input }) => {
      requireDemoServer();
      if (!isPostgres()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Demo mode requires PostgreSQL (uses PG schemas for isolation)",
        });
      }

      const schemaName = await buildDemoSchema(input.slug, ctx.scope.asOf);

      // Set HttpOnly cookie server-side so it's not accessible to JavaScript
      const cookieStore = await cookies();
      cookieStore.set(DEMO_COOKIE, input.slug, {
        path: "/",
        maxAge: 86400,
        sameSite: "strict",
        httpOnly: true,
      });

      return { ok: true, slug: input.slug, schemaName };
    }),
});
