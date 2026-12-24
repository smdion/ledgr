import { protectedProcedure } from "../../trpc";
import { relocationQuerySchema } from "@/lib/db/shapes/relocation-scenario";
import { computeRelocationAnalysis } from "@/server/services/projection/relocation-analysis";

export const relocationAnalysisProcedures = {
  /**
   * The Relocation tool: the current and the relocation budget and contribution choices compared,
   * with expenses, savings rate, FI target and age, and the earliest safe move age.
   */
  computeRelocationAnalysis: protectedProcedure
    .input(relocationQuerySchema)
    .query(({ ctx, input }) => computeRelocationAnalysis(ctx, input)),
};
