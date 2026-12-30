/** The Relocation tool's engine projection and analysis, and its saved comparisons. */
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { relocationRefusalText } from "@/lib/config/display-labels/relocation";
import { zId } from "@/lib/utils/zod-fields";
import { eq } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import {
  relocationQuerySchema,
  relocationScenarioParamsSchema,
} from "@/lib/db/shapes/relocation-scenario";
import { firstRow } from "@/lib/utils/first-row";
import { writtenRow } from "@/server/data/written-row";
import { listRelocationScenarios } from "@/server/data/relocation-scenarios";
import { writeStamp } from "@/lib/utils/clock";
import { computeRelocationFiProjection } from "@/server/services/projection/relocation-projection";
import { refusedRelocation } from "@/server/services/projection/relocation-refusal";
import { relocationAnalysisProcedures } from "./relocation-analysis";

export const relocationProjectionRouter = createTRPCRouter({
  ...relocationAnalysisProcedures,
  /**
   * Runs the full projection engine for current vs relocation scenarios to find the earliest
   * year the user can move and still retire at retirementAge; returns comparison rows and
   * the path that switches in moveYear, else in that earliest year (null when none works).
   * A scenario the save refuses returns only `refused`, the first reason.
   */
  computeRelocationFiProjection: protectedProcedure
    .input(relocationQuerySchema)
    .query(({ ctx, input }) => computeRelocationFiProjection(ctx, input)),

  relocationScenarios: createTRPCRouter({
    /** Saved comparisons, newest first; params null for one it can't read. */
    list: protectedProcedure.query(({ ctx }) =>
      listRelocationScenarios(ctx.db),
    ),
    /** Save a Relocation comparison: a new one, or the one `id` names; returns the row. Refuses a
     *  move after retirement while someone still works, a purchase before the move and a purchase loan with no term. */
    save: adminProcedure
      .input(
        z.object({
          id: zId.optional(),
          name: z.string().min(1),
          params: relocationScenarioParamsSchema,
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const refused = await refusedRelocation(
          ctx.db,
          ctx.scope.asOf,
          input.params,
        );
        if (refused)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: relocationRefusalText(refused),
          });
        if (input.id) {
          return ctx.db
            .update(schema.relocationScenarios)
            .set({
              name: input.name,
              params: input.params,
              updatedAt: writeStamp(),
            })
            .where(eq(schema.relocationScenarios.id, input.id))
            .returning()
            .then(writtenRow("Relocation comparison"));
        }
        return ctx.db
          .insert(schema.relocationScenarios)
          .values({ name: input.name, params: input.params })
          .returning()
          .then(firstRow);
      }),
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        ctx.db
          .delete(schema.relocationScenarios)
          .where(eq(schema.relocationScenarios.id, input.id)),
      ),
  }),
});
