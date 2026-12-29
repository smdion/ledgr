import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import { zCalendarDate, zId } from "@/lib/utils/zod-fields";
import { protectedProcedure, portfolioProcedure } from "../../trpc";
import * as schema from "@/lib/db/schema";
import { portfolioSnapshotInput } from "./portfolio-snapshot-input";
import { createCheckedPortfolioSnapshot } from "./snapshot-tax-types";
import {
  getLastSnapshotRow,
  getSnapshotRows,
} from "@/server/data/snapshot-rows";
import {
  removeYearWithoutSnapshot,
  yearStartQuestion,
} from "@/server/services/performance/year-records";
import { calendarYear } from "@/lib/utils/date";

export const portfolioSnapshotProcedures = {
  /** The latest snapshot with its accounts, to fill in a form; with a day, the last one on or before it. */
  getLatest: protectedProcedure
    .input(z.object({ onOrBefore: zCalendarDate }).optional())
    .query(async ({ ctx, input }) => {
      const latest = await getLastSnapshotRow(ctx.db, input?.onOrBefore);
      if (!latest) return null;
      const accounts = await getSnapshotRows(ctx.db, latest.id);
      return { snapshot: latest, accounts };
    }),

  /** The year a new snapshot of that day asks about for an account it adds (had before, or opened in it), and the accounts it needn't ask about; null when the answer can't matter. */
  getYearStartQuestion: protectedProcedure
    .input(z.object({ date: zCalendarDate }))
    .query(({ ctx, input }) =>
      yearStartQuestion(ctx.db, input.date, ctx.scope.today),
    ),

  /** Create a new snapshot with all its accounts in a single call. */
  create: portfolioProcedure
    .input(portfolioSnapshotInput)
    .mutation(({ ctx, input }) => createCheckedPortfolioSnapshot(ctx, input)),

  /** Delete a snapshot (cascades to its accounts); before any year is closed, year records nobody typed into go with the year's last one. */
  delete: portfolioProcedure
    .input(z.object({ id: zId }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(schema.portfolioSnapshots)
          .where(eq(schema.portfolioSnapshots.id, input.id))
          .returning({ date: schema.portfolioSnapshots.snapshotDate });
        if (deleted)
          await removeYearWithoutSnapshot(tx, calendarYear(deleted.date));
      }),
    ),
};
