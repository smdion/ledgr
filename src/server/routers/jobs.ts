import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import { eq, asc } from "drizzle-orm";
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../trpc";
import * as schema from "@/lib/db/schema";
import { renewAndRebuild } from "@/server/services/paycheck/net-pay-renewal";
import {
  updateInputOf,
  zCalendarDate,
  zId,
  zYear,
} from "@/lib/utils/zod-fields";
import { zNonNegativeDecimalFor } from "@/lib/db/column-bounds";
import { firstRow } from "@/lib/utils/first-row";
import { writtenRow } from "@/server/data/written-row";
import { deleteJobsAndEntries } from "@/server/data/delete-jobs";
import { personForSave } from "@/server/services/household/person-for-save";
import { personForUpdate } from "@/server/services/household/person-for-update";

// A job is identity/lifecycle only: pay schedule, W-4, bonus and salary fields live in
// the Salary Profile entry (salaryEntrySchema in json-schemas.ts).
const jobInput = z
  .object({
    personId: zId,
    employerName: z.string().trim().min(1),
    title: z.string().trim().nullable().optional(),
    startDate: zCalendarDate,
    endDate: zCalendarDate.nullable().optional(),
  })
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

// A job carries no salary of its own — creating one establishes no
// compensation at all until a Salary Profile gives it a complete entry
// (see resolveCompensation's docblock in lib/pure/household/compensation.ts).
const jobCreateInput = z.object(jobInput.shape);
const zAfterTaxAmount = zNonNegativeDecimalFor(
  schema.jobs.afterTaxContributionAmount,
);

export const jobsProcedures = {
  jobs: createTRPCRouter({
    /** Every job, speculative pegs included, by person then start date. */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.jobs)
        .orderBy(asc(schema.jobs.personId), asc(schema.jobs.startDate)),
    ),
    /**
     * Add a job, then rewrite the extra-paycheck rows in Savings and the budget; returns the job.
     */
    create: adminProcedure
      .input(jobCreateInput)
      .mutation(async ({ ctx, input: jobData }) => {
        await personForSave(ctx.db, { sent: jobData.personId }, "this job");
        const result = await ctx.db
          .insert(schema.jobs)
          .values(jobData)
          .returning()
          .then(firstRow);
        await renewAndRebuild(ctx);
        return result;
      }),
    /**
     * Save a job, then rewrite the extra-paycheck rows in Savings and the budget; returns the job.
     */
    update: adminProcedure
      .input(updateInputOf(jobInput))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        await personForUpdate(
          ctx.db,
          schema.jobs,
          id,
          data.personId,
          "this job",
        );
        const result = await ctx.db
          .update(schema.jobs)
          .set(data)
          .where(eq(schema.jobs.id, id))
          .returning()
          .then(writtenRow("Job"));
        await renewAndRebuild(ctx);
        return result;
      }),
    /**
     * Save the after-tax money put into a job's plan this tax year; null clears it (not entered).
     */
    setAfterTaxContribution: adminProcedure
      .input(z.object({ id: zId, amount: zAfterTaxAmount.nullable() }))
      .mutation(({ ctx, input: { id, amount } }) =>
        ctx.db
          .update(schema.jobs)
          .set({
            afterTaxContributionAmount: amount,
            afterTaxContributionYear:
              amount === null ? null : ctx.scope.asOf.getFullYear(),
          })
          .where(eq(schema.jobs.id, id))
          .returning()
          .then(writtenRow("Job")),
      ),
    /**
     * Save whether a job's January 1 check of `year` (this year or the next) was paid the December
     * before, then rewrite the extra-paycheck rows in Savings and the budget; returns the job.
     */
    setFirstCheckEarly: adminProcedure
      .input(z.object({ id: zId, year: zYear, early: z.boolean() }))
      .mutation(async ({ ctx, input: { id, year, early } }) => {
        const thisYear = ctx.scope.asOf.getFullYear();
        if (year !== thisYear && year !== thisYear + 1)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Only ${thisYear}'s or ${thisYear + 1}'s first check can be set.`,
          });
        const result = await ctx.db
          .update(schema.jobs)
          .set({ firstCheckEarlyYear: early ? year : null })
          .where(eq(schema.jobs.id, id))
          .returning()
          .then(writtenRow("Job"));
        await renewAndRebuild(ctx);
        return result;
      }),
    /**
     * Refused for the speculative job; deletes it with its Salary Profile entries, then rewrites
     * the extra-paycheck rows in Savings and the budget.
     */
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const existing = await ctx.db
          .select({ isSpeculative: schema.jobs.isSpeculative })
          .from(schema.jobs)
          .where(eq(schema.jobs.id, input.id));
        if (existing[0]?.isSpeculative) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Cannot delete the speculative job — it's a permanent peg for Salary Profile what-if scenarios.",
          });
        }
        await deleteJobsAndEntries(ctx.db, [input.id]);
        await renewAndRebuild(ctx);
        return { ok: true };
      }),
  }),
};
