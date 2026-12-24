/** Closing a year: the figures its review shows, and the save. */
import { z } from "zod/v4";
import { protectedProcedure } from "../../trpc";
import { zYear } from "@/lib/utils/zod-fields";
import { loadYearCloseFigures } from "@/server/services/performance/year-close-figures";
import { finalizeYearProcedures } from "./finalize-year";

export const closeYearProcedures = {
  /** What closing a year would store beside its accounts: cash, home, debts and
   *  income, with what Ledgr can't count. */
  getYearCloseFigures: protectedProcedure
    .input(z.object({ year: zYear }))
    .query(({ ctx, input }) =>
      loadYearCloseFigures(ctx.db, ctx.scope.asOf, input.year),
    ),
  ...finalizeYearProcedures,
};
