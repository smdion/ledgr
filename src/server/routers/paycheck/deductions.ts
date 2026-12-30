import { z } from "zod/v4";
import { updateInputOf, zId } from "@/lib/utils/zod-fields";
import { eq, asc } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { dropContributionActiveFields } from "@/server/data/delete-references";
import { writtenRow } from "@/server/data/written-row";
import { renewedAfter } from "@/server/services/paycheck/net-pay-renewal";

// No amountPerPeriod: a deduction is structural; its dollar amount is always a
// Contribution Profile's active-field entry. See applyDeductionActiveFields.
const deductionInput = z.object({
  jobId: zId,
  deductionName: z.string().trim().min(1),
  isPretax: z.boolean(),
  ficaExempt: z.boolean().default(false),
});

// Section 125 money is pre-tax for income tax AND FICA; an after-tax
// deduction can't skip FICA. The paycheck calculator also ignores the flag
// on an after-tax row (old backups), so this guards new writes.
const ficaExemptRequiresPretax = (data: {
  isPretax: boolean;
  ficaExempt: boolean;
}) => !data.ficaExempt || data.isPretax;

const ficaExemptRequiresPretaxIssue = {
  message: "A FICA-exempt deduction must also be pre-tax",
  path: ["ficaExempt"],
};

export const deductionsProcedures = {
  deductions: createTRPCRouter({
    /** Every paycheck deduction line, by job. */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.paycheckDeductions)
        .orderBy(asc(schema.paycheckDeductions.jobId)),
    ),
    /** Add a deduction's structure to a job; its amount is the Contribution Profile's. */
    create: adminProcedure
      .input(
        deductionInput.refine(
          ficaExemptRequiresPretax,
          ficaExemptRequiresPretaxIssue,
        ),
      )
      .mutation(({ ctx, input }) =>
        renewedAfter(
          ctx,
          ctx.db
            .insert(schema.paycheckDeductions)
            .values(input)
            .returning()
            .then(writtenRow("Deduction")),
        ),
      ),
    /**
     * Edit a deduction's structure (its amount is the Contribution Profile's); a
     * FICA-exempt deduction must be pre-tax, so ficaExempt is sent with isPretax.
     */
    update: adminProcedure
      .input(
        updateInputOf(deductionInput)
          .extend({ ficaExempt: z.boolean() })
          .refine(ficaExemptRequiresPretax, ficaExemptRequiresPretaxIssue),
      )
      .mutation(({ ctx, input: { id, ...data } }) =>
        renewedAfter(
          ctx,
          ctx.db
            .update(schema.paycheckDeductions)
            .set(data)
            .where(eq(schema.paycheckDeductions.id, id))
            .returning()
            .then(writtenRow("Deduction")),
        ),
      ),
    /** Delete a deduction and its entry in every Contribution Profile. */
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        renewedAfter(
          ctx,
          ctx.db.transaction(async (tx) => {
            await tx
              .delete(schema.paycheckDeductions)
              .where(eq(schema.paycheckDeductions.id, input.id));
            await dropContributionActiveFields(tx, "deductions", input.id);
          }),
        ),
      ),
  }),
};
