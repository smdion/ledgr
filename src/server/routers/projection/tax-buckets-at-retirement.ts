// Tax Buckets' "At Retirement" view: the "now" breakdown carried to
// computeProjection's retirement transition. In the projection router, so a
// write that invalidates the projection invalidates this view too.
import { z } from "zod/v4";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";
import {
  atRetirementInputs,
  atRetirementView,
} from "@/server/services/tax/tax-buckets-at-retirement";

export const taxBucketsAtRetirementRouter = createTRPCRouter({
  /** Tax Buckets' "At Retirement" entries, and the inflation and plan start
   *  Today's $ deflates by. */
  computeTaxBucketsAtRetirement: protectedProcedure
    .input(z.strictObject({ selection: profileSelectionSchema.optional() }))
    .query(async ({ ctx, input }) =>
      atRetirementView(...(await atRetirementInputs(ctx, input.selection))),
    ),
});
