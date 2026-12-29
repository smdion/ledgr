import { protectedProcedure } from "../../trpc";
import { relocationQuerySchema } from "@/lib/db/shapes/relocation-scenario";
import { computeRelocationAnalysis } from "@/server/services/projection/relocation-analysis";

export const relocationAnalysisProcedures = {
  /**
   * The Relocation tool's pickers: each side's Budget Profile totals, and what its Contribution
   * Profile saves. The move's figures come from `computeRelocationFiProjection`.
   */
  computeRelocationAnalysis: protectedProcedure
    .input(relocationQuerySchema)
    .query(({ ctx, input }) => computeRelocationAnalysis(ctx, input)),
};
