/** Brokerage router for managing taxable investment goals and API-linked account balances. */
import { TRPCError } from "@trpc/server";
import { eq, asc } from "drizzle-orm";
import { z } from "zod/v4";
import {
  createTRPCRouter,
  protectedProcedure,
  brokerageProcedure,
} from "../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { calendarYear } from "@/lib/utils/date";
import { toNumber } from "@/lib/utils/numbers";
import {
  getApiAccountBalanceMap,
  resolveAccountBalance,
} from "@/server/services/sync/api-balance-resolution";
import { getActiveBudgetApi, getApiConnection } from "@/lib/budget-api";
import {
  zCentsNumber,
  zDecimal,
  zId,
  zInt4,
  zYear,
} from "@/lib/utils/zod-fields";
import { SK_BROKERAGE_CONTRIBUTION_INCREASE } from "@/lib/constants/settings-keys";
import { writeAppSetting } from "@/server/data/settings";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { listBrokerageGoals } from "@/server/data/brokerage-goals";
import { getLastSnapshotRow } from "@/server/data/snapshot-rows";
import { writtenRow } from "@/server/data/written-row";
import { loadPortfolioParts } from "@/server/services/sync/portfolio-parts";
import { linkedByRemote } from "@/lib/utils/mapped-accounts";

/** Positive decimal amount — brokerage goal targets must be > 0. */
const zPositiveDecimal = zDecimal.refine((v) => Number(v) > 0);
const goalBounds = fitsColumnsOf(schema.brokerageGoals);

export const brokerageRouter = createTRPCRouter({
  // ══ GOALS ══

  /** The active brokerage goals, by target year then priority. */
  listGoals: protectedProcedure.query(({ ctx }) => listBrokerageGoals(ctx)),

  createGoal: brokerageProcedure
    .input(
      z
        .object({
          name: z.string().min(1),
          targetAmount: zPositiveDecimal,
          targetYear: zYear,
          priority: zInt4.default(0),
          notes: z.string().nullable().optional(),
        })
        .superRefine(goalBounds),
    )
    .mutation(async ({ ctx, input }) => {
      const thisYear = calendarYear(ctx.scope.today);
      if (input.targetYear < thisYear)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `The target year can't be before ${thisYear}.`,
        });
      const [row] = await ctx.db
        .insert(schema.brokerageGoals)
        .values({
          name: input.name,
          targetAmount: input.targetAmount,
          targetYear: input.targetYear,
          priority: input.priority,
          notes: input.notes ?? null,
        })
        .returning();
      return row;
    }),

  updateGoal: brokerageProcedure
    .input(
      z
        .object({
          id: zId,
          name: z.string().min(1).optional(),
          targetAmount: zPositiveDecimal.optional(),
          targetYear: zYear.optional(),
          priority: zInt4.optional(),
          isActive: z.boolean().optional(),
          notes: z.string().nullable().optional(),
        })
        .superRefine(goalBounds),
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...updates } = input;
      await ctx.db
        .update(schema.brokerageGoals)
        .set(updates)
        .where(eq(schema.brokerageGoals.id, id))
        .returning()
        .then(writtenRow("Brokerage goal"));
      return { ok: true };
    }),

  deleteGoal: brokerageProcedure
    .input(z.object({ id: zId }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(schema.brokerageGoals)
        .where(eq(schema.brokerageGoals.id, input.id));
      return { ok: true };
    }),

  // ══ SUMMARY (goals + API-resolved balances for brokerage page) ══

  /**
   * Active brokerage goals, the budget lines that fund a contribution account, and with a budget
   * API mapped, each snapshot account's balance from it where mapped, else the snapshot's.
   */
  computeSummary: protectedProcedure.query(async ({ ctx }) => {
    const [goals, budgetLinkRows] = await Promise.all([
      ctx.db
        .select()
        .from(schema.brokerageGoals)
        .where(eq(schema.brokerageGoals.isActive, true))
        .orderBy(
          asc(schema.brokerageGoals.targetYear),
          asc(schema.brokerageGoals.priority),
        ),
      // Budget links: which contribution accounts have a linked budget item?
      ctx.db
        .select({
          contributionAccountId: schema.budgetItems.contributionAccountId,
          performanceAccountId:
            schema.contributionAccounts.performanceAccountId,
          budgetItemName: schema.budgetItems.subcategory,
          budgetCategory: schema.budgetItems.category,
          accountType: schema.contributionAccounts.accountType,
        })
        .from(schema.budgetItems)
        .innerJoin(
          schema.contributionAccounts,
          eq(
            schema.budgetItems.contributionAccountId,
            schema.contributionAccounts.id,
          ),
        ),
    ]);

    // Resolve API balances for linked portfolio accounts
    const apiBalances: Array<{
      performanceAccountId: number;
      accountCategory: string;
      resolvedBalance: number;
      snapshotBalance: number;
      source: "api" | "snapshot";
    }> = [];

    try {
      const active = await getActiveBudgetApi(ctx.db);
      if (active !== "none") {
        const conn = await getApiConnection(ctx.db, active);
        const mappings = (conn?.accountMappings ?? []).filter(
          (m) => m.performanceAccountId != null,
        );

        if (mappings.length > 0) {
          // Get latest snapshot accounts
          const latestSnapshot = await getLastSnapshotRow(ctx.db);

          if (latestSnapshot) {
            const [parts, perfAccounts] = await Promise.all([
              loadPortfolioParts(ctx.db, latestSnapshot.id),
              listPerformanceAccounts(ctx.db),
            ]);
            const perfAccountMap = new Map(perfAccounts.map((p) => [p.id, p]));

            const apiBalanceMap = await getApiAccountBalanceMap(ctx.db, active);

            // Aggregate snapshot balances by performanceAccountId
            const balanceByPerfId = new Map<number, number>();
            for (const part of parts) {
              balanceByPerfId.set(
                part.performanceAccountId,
                (balanceByPerfId.get(part.performanceAccountId) ?? 0) +
                  part.balance,
              );
            }

            // Each account's mapping, where its budget account is linked to all its parts:
            // a balance that covers one part isn't the account's.
            const mappingByPerfId = new Map(
              [...linkedByRemote(mappings, parts).values()].flatMap((linked) =>
                linked.mappings
                  .filter((m) =>
                    parts.every(
                      (part) =>
                        part.performanceAccountId !== m.performanceAccountId ||
                        linked.accounts.includes(part),
                    ),
                  )
                  .map((m) => [m.performanceAccountId!, m] as const),
              ),
            );

            // Resolve each performance account's balance
            for (const [perfId, snapshotBalance] of balanceByPerfId) {
              const mapping = mappingByPerfId.get(perfId);
              const resolved = resolveAccountBalance(
                snapshotBalance,
                mapping,
                apiBalanceMap,
              );
              apiBalances.push({
                performanceAccountId: perfId,
                accountCategory:
                  perfAccountMap.get(perfId)?.accountType ?? "brokerage",
                resolvedBalance: resolved.balance,
                snapshotBalance: snapshotBalance,
                source: resolved.source,
              });
            }
          }
        }
      }
    } catch {
      // API resolution is best-effort — fall back to snapshot balances
    }

    return {
      goals: goals.map((g) => ({
        id: g.id,
        name: g.name,
        targetAmount: toNumber(g.targetAmount),
        targetYear: g.targetYear,
        priority: g.priority,
        isActive: g.isActive,
        notes: g.notes,
      })),
      apiBalances,
      budgetLinks: budgetLinkRows
        .filter((r) => r.contributionAccountId != null)
        .map((r) => ({
          // The tracked account the linked contribution funds — rows match
          // on it, never on the account type (two brokerage accounts share
          // one type).
          performanceAccountId: r.performanceAccountId,
          accountType: r.accountType,
          budgetItemName: r.budgetItemName,
          budgetCategory: r.budgetCategory,
        })),
    };
  }),

  // ══ SETTINGS ══

  /** Save the fixed dollars Portfolio brokerage saving rises by each year; 0 for none. */
  setContributionIncrease: brokerageProcedure
    .input(z.object({ amount: zCentsNumber.min(0) }))
    .mutation(async ({ ctx, input }) => {
      await writeAppSetting(
        ctx.db,
        SK_BROKERAGE_CONTRIBUTION_INCREASE,
        String(input.amount),
      );
      return { ok: true };
    }),
});
