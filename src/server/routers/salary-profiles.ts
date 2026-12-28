/**
 * Salary Profiles: named per-job salary sets, each a complete independent world keyed by jobId;
 * an entry is complete (salary + bonus terms) or absent (DESIGN § Profiles and Plans: the rules).
 */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { TRPCError } from "@trpc/server";
import { renewAndRebuild } from "@/server/services/paycheck/net-pay-renewal";
import { createTRPCRouter } from "../trpc";
import { protectedProcedure, contributionProfileProcedure } from "../trpc";
import * as schema from "@/lib/db/schema";
import { salaryEntrySchema } from "@/lib/db/shapes/json-schemas";
import { salaryEntryWriteSchema } from "@/lib/db/shapes/salary-entry-write";
import type { SalaryEntryMap } from "@/lib/pure/household/compensation";
import { plannedJobs, todaysJobs } from "@/lib/pure/household/profiles";
import { sumBy } from "@/lib/utils/math";
import { activeProfileId } from "@/server/data/active-profile";
import { listJobs } from "@/server/data/people";
import { checkSalaryEntries } from "@/lib/db/stored-salary-entries";
import { parseKeepingNewKeys } from "@/lib/db/stored-shape";
import {
  createProfile,
  deleteProfile,
  duplicateProfile,
  setActiveProfile,
} from "@/server/services/profiles/profile-lifecycle";
import { loadSalaryProfileDetail } from "@/server/services/profiles/salary-profile";
import {
  checkedSalaryEntries,
  datedSetBonus,
  mergeSalaryEntries,
  refuseEntriesWithoutJobs,
  updateSalaryProfile,
} from "@/server/services/profiles/salary-entry-writes";

/** How much this profile specifies, for the list view's at-a-glance summary: its entries, and the
 *  salaries of the jobs paid today (`todaysJobs`), so an ended job adds none. */
function summarizeEntries(
  salaries: SalaryEntryMap,
  paidJobs: readonly { id: number }[],
) {
  const paid = paidJobs.flatMap((job) => salaries[String(job.id)] ?? []);
  return {
    pinnedCount: Object.keys(salaries).length,
    pinnedSalaryTotal: sumBy(paid, (entry) => entry.salary),
  };
}

/** After an edit to `profileId`, when it is the active profile (a non-active edit must not rewrite
 *  a plan): renews its saved extra-paycheck net pay and rewrites the rows. Returns a renewed row. */
async function renewIfActive(
  ctx: Parameters<typeof renewAndRebuild>[0],
  profileId: number,
) {
  if ((await activeProfileId(ctx.db, "salary")) !== profileId) return;
  return renewAndRebuild(ctx);
}

export const salaryProfileRouter = createTRPCRouter({
  /** All salary profiles, oldest first. Real rows only. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const profiles = await ctx.db
      .select()
      .from(schema.salaryProfiles)
      .orderBy(schema.salaryProfiles.createdAt);
    const { asOf } = ctx.scope;
    const jobs = await ctx.scope.load(listJobs);
    const paidJobs = todaysJobs(plannedJobs(jobs, asOf), asOf);

    return profiles.map((p) => {
      const salaries = checkSalaryEntries(p).salaries;
      const { pinnedCount, pinnedSalaryTotal } = summarizeEntries(
        salaries,
        paidJobs,
      );
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        createdAt: p.createdAt.toISOString(),
        salaries,
        pinnedCount,
        pinnedSalaryTotal,
      };
    });
  }),

  /** One profile plus per-person resolved rows: what it produces for each job, in one round trip. */
  getById: protectedProcedure
    .input(z.object({ id: zId }))
    .query(({ ctx, input }) => loadSalaryProfileDetail(ctx, input)),

  /**
   * Create a profile with EMPTY `salaries`: a new profile never inherits another's entries.
   */
  create: contributionProfileProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100),
        description: z.string().max(500).optional(),
        salaries: z.record(z.string(), salaryEntryWriteSchema).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const salaries = await checkedSalaryEntries(ctx, input.salaries);
      return createProfile(ctx.db, "salary", { ...input, salaries });
    }),

  /**
   * Duplicate a profile's job entries into a new, inactive profile. Each entry's
   * `extraPaycheckRouting` is reset to `null`: it is a snapshot of the source's net pay,
   * and activating the duplicate would materialize transactions off it.
   */
  duplicate: contributionProfileProcedure
    .input(
      z.object({
        sourceProfileId: zId,
        name: z.string().min(1).max(100),
      }),
    )
    .mutation(({ ctx, input }) => duplicateProfile(ctx.db, "salary", input)),

  /** Rename a Salary profile or replace its entries (W-4 brackets checked); the active profile's extra-paycheck routing refreshes. */
  update: contributionProfileProcedure
    .input(
      z.object({
        id: zId,
        name: z.string().min(1).max(100).optional(),
        description: z.string().max(500).nullish(),
        salaries: z.record(z.string(), salaryEntryWriteSchema).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const salaries = await checkedSalaryEntries(ctx, input.salaries);

      const updates: Partial<typeof schema.salaryProfiles.$inferInsert> = {};
      if (input.name !== undefined) updates.name = input.name;
      if (input.description !== undefined)
        updates.description = input.description ?? null;
      if (salaries !== undefined) updates.salaries = salaries;

      const updated = await updateSalaryProfile(ctx.db, input.id, updates);

      if (input.salaries !== undefined) {
        const refreshed = await renewIfActive(ctx, input.id);
        if (refreshed) return refreshed;
      }

      return updated;
    }),

  /**
   * Field-level patch of one job's entry (`unset` clears named keys); the merged result
   * must still be a complete entry. Read-merge-write runs in a transaction holding the
   * profile's row lock, so overlapping patches can't clobber each other. Also creates a new entry.
   */
  patchEntry: contributionProfileProcedure
    .input(
      z.object({
        id: zId,
        jobId: zId,
        fields: salaryEntryWriteSchema.partial(),
        unset: z.array(z.string()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const updated = await ctx.db.transaction(async (tx) => {
        const key = String(input.jobId);
        await refuseEntriesWithoutJobs(tx, [key]);
        return mergeSalaryEntries(tx, input.id, async (salaries) => {
          const mergedEntry: Record<string, unknown> = { ...salaries[key] };
          for (const field of input.unset ?? []) delete mergedEntry[field];
          Object.assign(mergedEntry, datedSetBonus(input.fields, ctx.scope));

          const parsed = parseKeepingNewKeys(salaryEntrySchema, mergedEntry);
          if (!parsed.success) {
            // Message only, no `cause` — trpc.ts's errorFormatter attaches a
            // `data.zodError` for any BAD_REQUEST caused by a ZodError, and
            // friendlyMutationError prefers that over this message.
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `Invalid salary entry after patch: ${parsed.issues[0]?.message}`,
            });
          }

          await checkedSalaryEntries(
            { db: tx, scope: ctx.scope },
            { [key]: parsed.data },
          );
          return { ...salaries, [key]: parsed.data };
        });
      });

      return (await renewIfActive(ctx, input.id)) ?? updated;
    }),

  /**
   * Remove one job's entry from a profile: the job then contributes $0, like a job never
   * added. Same transactional read-merge-write pattern as patchEntry.
   */
  removeEntry: contributionProfileProcedure
    .input(z.object({ id: zId, jobId: zId }))
    .mutation(async ({ ctx, input }) => {
      const updated = await mergeSalaryEntries(
        ctx.db,
        input.id,
        ({ [String(input.jobId)]: _removed, ...rest }) => rest,
      );

      return (await renewIfActive(ctx, input.id)) ?? updated;
    }),

  /**
   * Delete a profile. Blocked when it's the last one, the globally-active one, or any
   * Plan still uses it (the scenarios FK is `set null`).
   */
  delete: contributionProfileProcedure
    .input(z.object({ id: zId }))
    .mutation(({ ctx, input }) => deleteProfile(ctx.db, "salary", input.id)),

  /**
   * Mark a profile as the globally-active one, or clear the setting with `id: null`;
   * see contributionProfile.setActive for why it isn't settings.appSettings.upsert.
   */
  setActive: contributionProfileProcedure
    .input(z.object({ id: zId.nullable() }))
    .mutation(async ({ ctx, input }) => {
      const ack = await setActiveProfile(ctx.db, "salary", input.id);
      await renewAndRebuild(ctx);
      return ack;
    }),
});
