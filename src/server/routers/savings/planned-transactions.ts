import { eq, and, ne } from "drizzle-orm";
import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
  savingsProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { loadSavingsGoalLinks } from "@/server/data/category-links";
import {
  updateInputOf,
  zCalendarDate,
  zDecimal,
  zId,
  zInt4,
  zMonthKey,
} from "@/lib/utils/zod-fields";
import { getActiveBudgetApi, cacheGet } from "@/lib/budget-api";
import { firstRow } from "@/lib/utils/first-row";
import { writtenRow } from "@/server/data/written-row";
import {
  loadPlannedTransactions,
  settleOccurrences,
} from "@/server/services/savings/planned-transactions";

/** `plannedTxId` is text for an extra-paycheck deposit not settled yet (computeSummary's id). */
const occurrenceInput = z.object({
  plannedTxId: z.union([zId, z.string()]),
  occurrenceMonth: zMonthKey,
});

const plannedTransactionInput = z.object({
  goalId: zId,
  transactionDate: zCalendarDate,
  amount: zDecimal, // positive = deposit, negative = withdrawal
  description: z.string().min(1),
  isRecurring: z.boolean().default(false),
  recurrenceMonths: zInt4.min(1).nullable().optional(),
});
const plannedBounds = fitsColumnsOf(schema.savingsPlannedTransactions);

export const plannedTransactionProcedures = {
  // ══ PLANNED TRANSACTIONS ══
  plannedTransactions: createTRPCRouter({
    create: savingsProcedure
      .input(plannedTransactionInput.superRefine(plannedBounds))
      .mutation(({ ctx, input }) =>
        ctx.db
          .insert(schema.savingsPlannedTransactions)
          .values(input)
          .returning()
          .then(firstRow),
      ),
    /**
     * Refused for an extra-paycheck (rule) row; a transfer's other leg takes the same date,
     * description and recurrence and the mirrored amount. Returns the row.
     */
    update: savingsProcedure
      .input(updateInputOf(plannedTransactionInput).superRefine(plannedBounds))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const [row] = await ctx.db
          .select({
            source: schema.savingsPlannedTransactions.source,
            transferPairId: schema.savingsPlannedTransactions.transferPairId,
          })
          .from(schema.savingsPlannedTransactions)
          .where(eq(schema.savingsPlannedTransactions.id, id));
        if (row?.source === "rule") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "Auto-generated transactions cannot be edited. Manage them via the Extra Paychecks tab.",
          });
        }
        return ctx.db.transaction(async (tx) => {
          const updated = await tx
            .update(schema.savingsPlannedTransactions)
            .set(data)
            .where(
              and(
                eq(schema.savingsPlannedTransactions.id, id),
                eq(schema.savingsPlannedTransactions.source, "manual"),
              ),
            )
            .returning()
            .then(writtenRow("Planned transaction"));
          // A transfer's two legs move together: the other leg takes the
          // saved date, description and recurrence, and the mirrored amount.
          if (row?.transferPairId) {
            const [other] = await tx
              .select({
                id: schema.savingsPlannedTransactions.id,
                goalId: schema.savingsPlannedTransactions.goalId,
              })
              .from(schema.savingsPlannedTransactions)
              .where(
                and(
                  eq(
                    schema.savingsPlannedTransactions.transferPairId,
                    row.transferPairId,
                  ),
                  ne(schema.savingsPlannedTransactions.id, id),
                ),
              );
            if (other) {
              if (other.goalId === data.goalId)
                throw new TRPCError({
                  code: "BAD_REQUEST",
                  message: "A transfer can't go to the fund it comes from",
                });
              await tx
                .update(schema.savingsPlannedTransactions)
                .set({
                  transactionDate: updated.transactionDate,
                  description: updated.description,
                  isRecurring: updated.isRecurring,
                  recurrenceMonths: updated.recurrenceMonths,
                  amount: String(-Number(updated.amount)),
                })
                .where(eq(schema.savingsPlannedTransactions.id, other.id));
            }
          }
          return updated;
        });
      }),
    /**
     * Refused for an extra-paycheck (rule) row; deleting either leg of a transfer deletes both.
     */
    delete: savingsProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const [row] = await ctx.db
          .select({
            source: schema.savingsPlannedTransactions.source,
            transferPairId: schema.savingsPlannedTransactions.transferPairId,
          })
          .from(schema.savingsPlannedTransactions)
          .where(eq(schema.savingsPlannedTransactions.id, input.id));
        if (row?.source === "rule") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "Auto-generated transactions cannot be deleted. Manage them via the Extra Paychecks tab.",
          });
        }
        // Half a transfer is money from nowhere: both legs go.
        if (row?.transferPairId)
          return ctx.db
            .delete(schema.savingsPlannedTransactions)
            .where(
              eq(
                schema.savingsPlannedTransactions.transferPairId,
                row.transferPairId,
              ),
            );
        return ctx.db
          .delete(schema.savingsPlannedTransactions)
          .where(
            and(
              eq(schema.savingsPlannedTransactions.id, input.id),
              eq(schema.savingsPlannedTransactions.source, "manual"),
            ),
          );
      }),
    // Settlement is per occurrence (plannedTxId + occurrenceMonth), so settling one
    // never hides a recurring row's other occurrences. Always an explicit user action.
    settle: savingsProcedure
      .input(occurrenceInput)
      .mutation(({ ctx, input }) => settleOccurrences(ctx, [input])),
    /**
     * Settle several occurrences in one transaction; a transfer's legs settle together.
     */
    settleMany: savingsProcedure
      .input(z.object({ occurrences: z.array(occurrenceInput) }))
      .mutation(({ ctx, input }) => settleOccurrences(ctx, input.occurrences)),
    // Presence-based hint, never a write: any real transaction in the goal's linked
    // category on/after the planned date, same month, suggests settling. Amounts aren't
    // matched (a trip is many small charges); the user confirms via settle/settleMany.
    getSettlementSuggestions: protectedProcedure.query(async ({ ctx }) => {
      const active = await getActiveBudgetApi(ctx.db);
      if (active === "none") return { suggestions: [] };

      const transactionsCache = await cacheGet(ctx.db, active, "transactions");
      if (!transactionsCache) return { suggestions: [] };
      const realTransactions = transactionsCache.data;

      const [rows, goals] = await Promise.all([
        loadPlannedTransactions(ctx.scope),
        ctx.db.select({ id: schema.savingsGoals.id }).from(schema.savingsGoals),
      ]);

      const settlementGoalLinks = await loadSavingsGoalLinks(
        ctx.db,
        goals.map((g) => g.id),
        active,
        "primary",
      );
      const apiCategoryByGoal = new Map(
        [...settlementGoalLinks.entries()].map(([goalId, link]) => [
          goalId,
          link.categoryId,
        ]),
      );

      // Real transactions grouped by category + month ("YYYY-MM"), keeping
      // only the earliest date per group (the check is "is there activity
      // on/after the planned date", so the earliest is the strictest test).
      const realByCategoryMonth = new Map<string, string>();
      for (const t of realTransactions) {
        if (t.deleted || !t.categoryId) continue;
        const month = t.date.slice(0, 7);
        const key = `${t.categoryId}:${month}`;
        const existing = realByCategoryMonth.get(key);
        if (!existing || t.date < existing) {
          realByCategoryMonth.set(key, t.date);
        }
      }

      const suggestions: z.output<typeof occurrenceInput>[] = [];
      for (const row of rows) {
        const categoryId = apiCategoryByGoal.get(row.goalId);
        if (!categoryId) continue;
        // v1 scope: only the row's own occurrence, not every future
        // occurrence of a recurring row — a future occurrence can't have a
        // matching real transaction yet anyway.
        const occurrenceMonth = row.transactionDate.slice(0, 7);
        if (row.settledOccurrences.includes(occurrenceMonth)) continue;
        const earliestReal = realByCategoryMonth.get(
          `${categoryId}:${occurrenceMonth}`,
        );
        if (earliestReal && earliestReal >= row.transactionDate) {
          suggestions.push({ plannedTxId: row.id, occurrenceMonth });
        }
      }
      return { suggestions };
    }),
  }),
};
