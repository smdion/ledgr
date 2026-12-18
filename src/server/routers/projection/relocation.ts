/** The Relocation tool's engine projection and analysis, and CRUD for the
 *  Tools page's saved relocation scenarios. */
import { z } from "zod/v4";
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
import { listRelocationScenarios } from "@/server/data/relocation-scenarios";
import { writeStamp } from "@/lib/utils/clock";
import { computeRelocationFiProjection } from "@/server/services/projection/relocation-projection";
import { loadFiSpendingMode } from "@/server/services/net-worth/fi-spending";
import { relocationAnalysisProcedures } from "./relocation-analysis";

export const relocationProjectionRouter = createTRPCRouter({
  ...relocationAnalysisProcedures,
  /**
   * Runs the full projection engine for current vs relocation scenarios to find the earliest
   * year the user can move and still retire at retirementAge; returns comparison rows and,
   * with moveYear, a blended projection switching paths at that year.
   */
  computeRelocationFiProjection: protectedProcedure
    .input(relocationQuerySchema)
    .query(async ({ ctx, input }) =>
      computeRelocationFiProjection(ctx, input, await loadFiSpendingMode(ctx)),
    ),

  relocationScenarios: createTRPCRouter({
    /** Saved comparisons, newest first; params null for one it can't read. */
    list: protectedProcedure.query(({ ctx }) =>
      listRelocationScenarios(ctx.db),
    ),
    /** Save a Relocation comparison: a new one, or the one `id` names; returns the row. */
    save: adminProcedure
      .input(
        z.object({
          id: zId.optional(),
          name: z.string().min(1),
          params: relocationScenarioParamsSchema,
        }),
      )
      .mutation(async ({ ctx, input }) => {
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
            .then(firstRow);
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
