import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import {
  protectedProcedure,
  adminProcedure,
  publicProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { onboardingWizardDone, firstRunState } from "@/server/data/first-run";
import { forgetSetupCode, isSetupCode } from "@/server/data/setup-code";
import { lockForTransaction } from "@/server/data/lock-row";
import {
  firstHouseholdInput,
  saveFirstHousehold,
} from "@/server/services/household/first-household";
import type { DbOrTx } from "@/lib/db";

/** Refuse unless the install still needs its first admin (first-run.ts). */
async function requireAdminNeeded(db: DbOrTx): Promise<void> {
  if ((await firstRunState(db)).adminNeeded) return;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message:
      "A local admin account already exists, or onboarding is complete. Sign in to continue.",
  });
}

export const onboardingProcedures = {
  /**
   * Whether onboarding is complete: the wizard finished, or a person exists.
   */
  getOnboardingStatus: protectedProcedure.query(async ({ ctx }) => {
    return { complete: await onboardingWizardDone(ctx.db) };
  }),

  /**
   * First-time setup's one save: the people, filing status, jobs with their pay, savings
   * accounts with today's balances, first Retirement profile and tax-data choice, all or nothing.
   * Refused once a person exists or setup is complete.
   */
  saveSetup: adminProcedure
    .input(firstHouseholdInput)
    .mutation(({ ctx, input }) => saveFirstHousehold(ctx, input)),

  /** Signed-out callers read this too: /login and the wizard offer
   *  "Create the first admin" only while it says so. */
  getFirstRunState: publicProcedure.query(({ ctx }) => firstRunState(ctx.db)),

  /**
   * Create the first local admin. Public (no session yet); allowed only with the setup code from
   * the server's log, while `firstRunState` says an admin is needed, rechecked under a
   * transaction lock.
   */
  createLocalAdmin: publicProcedure
    .input(
      z.object({
        setupCode: z.string().min(1, "Setup code is required").max(100),
        name: z.string().min(1, "Name is required").max(100),
        email: z.string().email("Invalid email address").max(200),
        password: z
          .string()
          .min(12, "Password must be at least 12 characters")
          .refine(
            (p) => /[A-Z]/.test(p) && /[0-9]/.test(p),
            "Password must contain at least one uppercase letter and one digit",
          ),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Refused cheaply, before the write transaction and the password hash.
      await requireAdminNeeded(ctx.db);
      if (!isSetupCode(input.setupCode))
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "That isn't the setup code. Use the newest setup_code line in the server's log: each restart makes a new code.",
        });
      const passwordHash = await hashPassword(input.password);
      const admin = await ctx.db.transaction(async (tx) => {
        await lockForTransaction(tx, "first-local-admin");
        await requireAdminNeeded(tx);
        const [created] = await tx
          .insert(schema.localAdmins)
          .values({
            name: input.name.trim(),
            email: input.email.toLowerCase().trim(),
            passwordHash,
          })
          .returning({ id: schema.localAdmins.id });
        return created!;
      });
      forgetSetupCode();

      return { id: admin.id };
    }),

  /**
   * Test whether OIDC (Authentik) is configured and reachable.
   * Checks env vars and fetches the issuer's well-known endpoint.
   */
  getOidcStatus: publicProcedure.query(async () => {
    const issuer = process.env.AUTH_AUTHENTIK_ISSUER;
    const clientId = process.env.AUTH_AUTHENTIK_ID;
    const clientSecret = process.env.AUTH_AUTHENTIK_SECRET;

    const configured = !!(issuer && clientId && clientSecret);
    if (!configured) {
      return { configured: false, reachable: false, issuer: null };
    }

    try {
      const wellKnown = `${issuer}/.well-known/openid-configuration`;
      // Plain fetch, not fetchChecked: the URL is the operator's own env,
      // never a request's, and the issuer is usually a LAN host.
      const res = await fetch(wellKnown, {
        signal: AbortSignal.timeout(5000),
      });
      return {
        configured: true,
        reachable: res.ok,
        issuer,
      };
    } catch {
      return { configured: true, reachable: false, issuer };
    }
  }),
};
