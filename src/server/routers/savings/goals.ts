import { eq, inArray } from "drizzle-orm";
import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
  savingsProcedure,
  type Context,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { getResolvedGoalAllocations } from "@/server/services/savings/savings-allocation";
import {
  setBudgetItemLink,
  loadSavingsGoalLinks,
  copySavingsGoalLinks,
} from "@/server/data/category-links";
import { listBudgetProfileIds } from "@/server/data/budget-rows";
import { loadItemToFund } from "@/server/services/savings/item-to-fund";
import { sumBy } from "@/lib/utils/math";
import { loadSavingsFunds } from "@/server/data/savings-funds";
import {
  clearEmergencyFund,
  savingFund,
  setEmergencyFund,
} from "@/server/services/savings/emergency-fund-mark";
import { requireLockedBudgetProfile } from "@/server/services/budget/budget-client";
import {
  updateInputOf,
  zCalendarDate,
  zDecimal,
  zId,
  zInt4,
} from "@/lib/utils/zod-fields";
import {
  targetModeSchema,
  budgetApiServiceSchema,
} from "@/lib/config/enum-values.schema";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import { getActiveBudgetApi } from "@/lib/budget-api";
import { firstRow } from "@/lib/utils/first-row";

/**
 * Delete a savings goal, detaching its sub-goals first (they become top-level): SQLite
 * installs may have no foreign key on parent_goal_id, and an orphan disappears from Savings.
 */
async function deleteSavingsGoal(db: Context["db"], id: number) {
  await db.transaction(async (tx) => {
    await tx
      .update(schema.savingsGoals)
      .set({ parentGoalId: null })
      .where(eq(schema.savingsGoals.parentGoalId, id));
    await tx.delete(schema.savingsGoals).where(eq(schema.savingsGoals.id, id));
  });
}

const savingsGoalInput = z.object({
  name: z.string().min(1),
  parentGoalId: zId.nullable().optional(),
  targetAmount: zDecimal.nullable().optional(),
  targetMonths: zInt4.nullable().optional(),
  targetDate: zCalendarDate.nullable().optional(),
  priority: zInt4.default(0),
  isActive: z.boolean().default(true),
  targetMode: targetModeSchema.default("fixed"),
});
const goalBounds = fitsColumnsOf(schema.savingsGoals);

export const goalProcedures = {
  // ══ CONVERSION: BUDGET ITEM ↔ SAVINGS GOAL ══

  /** What converting a budget item into a savings goal does: in the other Budget Profiles that have the same line, what the goal gets a month there and whether the line goes; and what the Retirement budget loses a year. */
  computeItemToFund: protectedProcedure
    .input(z.object({ budgetItemId: zId }))
    .query(async ({ ctx, input }) => {
      const parts = await loadItemToFund(ctx.db, input.budgetItemId);
      return {
        others: parts.flatMap(({ profileName, monthly, line }) =>
          line && line.id !== input.budgetItemId
            ? [{ profileName, monthly, removed: line.removed }]
            : [],
        ),
        retirementLoss: sumBy(parts, (p) => p.retirementLoss),
      };
    }),

  /** Convert a budget item into a savings goal, transferring its monthly amount and the API category link. The same line in another Budget Profile goes too, and the goal gets that line's own amount there; a line linked to something the goal can't carry stays, with $0 for the goal. */
  convertBudgetItemToGoal: savingsProcedure
    .input(
      z
        .object({
          budgetItemId: zId,
          goalName: z.string().min(1),
          targetAmount: zDecimal.nullable().optional(),
          targetMode: targetModeSchema.default("ongoing"),
          // Which service's link to carry over; omitted copies every service the item
          // is linked to.
          service: budgetApiServiceSchema.optional(),
        })
        .superRefine(goalBounds),
    )
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        // An item can link to EACH service at once; an explicit `input.service` copies
        // just that one, omitted copies every linked service so none is lost.
        const servicesToCopy = input.service
          ? [input.service]
          : BUDGET_API_SERVICE_VALUES;
        const parts = await loadItemToFund(
          tx,
          input.budgetItemId,
          servicesToCopy,
        );

        // Create the savings goal WITHOUT the raw (dead) API-linking columns —
        // the link, if any, is copied below via copySavingsGoalLinks.
        const [goal] = await tx
          .insert(schema.savingsGoals)
          .values({
            name: input.goalName,
            targetAmount: input.targetAmount ?? null,
            targetMode: input.targetMode,
          })
          .returning();

        if (goal) {
          for (const service of servicesToCopy) {
            await copySavingsGoalLinks(tx, {
              fromBudgetItemId: input.budgetItemId,
              toSavingsGoalId: goal.id,
              service,
            });
          }
          await tx.insert(schema.savingsGoalProfileAllocations).values(
            parts.map((p) => ({
              goalId: goal.id,
              budgetProfileId: p.profileId,
              allocationPercent: null,
              monthlyContribution: String(p.monthly),
            })),
          );
        }

        const removedIds = parts.flatMap(({ line }) =>
          line?.removed ? [line.id] : [],
        );
        await tx
          .delete(schema.budgetItems)
          .where(inArray(schema.budgetItems.id, removedIds));

        return goal;
      }),
    ),

  /** Convert a savings goal into a budget item, transferring the API category link. */
  convertGoalToBudgetItem: savingsProcedure
    .input(
      z.object({
        goalId: zId,
        category: z.string().min(1),
        subcategory: z.string().min(1),
        isEssential: z.boolean().default(false),
        profileId: zId.optional(),
        // Which service's link to carry over; omitted copies every service the goal
        // is linked to.
        service: budgetApiServiceSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // Fetch the savings goal
      const [goal] = await ctx.db
        .select()
        .from(schema.savingsGoals)
        .where(eq(schema.savingsGoals.id, input.goalId));
      if (!goal)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Savings goal not found",
        });

      return ctx.db.transaction(async (tx) => {
        // Target profile: input.profileId (a non-active profile a Plan uses
        // or the page shows), else the active one, read under its row lock
        // (the item is sized by its columns).
        const profile = await requireLockedBudgetProfile(tx, input.profileId);
        // The funding carries over: the item budgets what this profile was
        // putting into the goal each month, in every column.
        const funding = await getResolvedGoalAllocations(
          tx,
          [goal],
          profile.id,
        );
        const numCols = profile.columnLabels.length;
        const amounts = new Array(numCols).fill(
          funding.get(goal.id)?.monthlyContribution ?? 0,
        ) as number[];

        // Place at end of category
        const existingItems = await tx
          .select({
            sortOrder: schema.budgetItems.sortOrder,
            category: schema.budgetItems.category,
          })
          .from(schema.budgetItems)
          .where(eq(schema.budgetItems.profileId, profile.id));
        const sameCat = existingItems.filter(
          (i) => i.category === input.category,
        );
        const maxSort =
          sameCat.length > 0
            ? Math.max(...sameCat.map((i) => i.sortOrder))
            : existingItems.length > 0
              ? Math.max(...existingItems.map((i) => i.sortOrder))
              : 0;

        // Create budget item WITHOUT the raw (dead) API-linking columns — the
        // link, if any, is copied below.
        const [item] = await tx
          .insert(schema.budgetItems)
          .values({
            profileId: profile.id,
            category: input.category,
            subcategory: input.subcategory,
            amounts,
            isEssential: input.isEssential,
            sortOrder: maxSort + 1,
          })
          .returning();

        if (item) {
          // As in convertBudgetItemToGoal: explicit input.service copies that one link,
          // omitted copies every service the goal is linked to.
          const servicesToCopy = input.service
            ? [input.service]
            : BUDGET_API_SERVICE_VALUES;
          for (const service of servicesToCopy) {
            const goalLinks = await loadSavingsGoalLinks(
              tx,
              [goal.id],
              service,
              "primary",
            );
            const goalLink = goalLinks.get(goal.id);
            if (goalLink) {
              await setBudgetItemLink(tx, {
                budgetItemId: item.id,
                service,
                categoryId: goalLink.categoryId,
                categoryName: goalLink.categoryName,
                syncDirection: "pull",
                lastSyncedAt: goalLink.lastSyncedAt,
              });
            }
          }
        }

        // Delete the savings goal (cascades to savings_monthly, planned
        // transactions, overrides; sub-goals become top-level)
        await deleteSavingsGoal(tx, input.goalId);

        return item;
      });
    }),

  savingsGoals: createTRPCRouter({
    // General-purpose list (the Savings page uses computeSummary instead); its API
    // link fields still reflect the resolved link, not the raw columns.
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await loadSavingsFunds(ctx.db);
      const active = await getActiveBudgetApi(ctx.db);
      const links =
        active === "none"
          ? new Map()
          : await loadSavingsGoalLinks(
              ctx.db,
              rows.map((r) => r.id),
              active,
              "primary",
            );
      return rows.map((r) => {
        const link = links.get(r.id);
        return {
          ...r,
          apiCategoryId: link?.categoryId ?? null,
          apiCategoryName: link?.categoryName ?? null,
          isApiSyncEnabled: !!link,
        };
      });
    }),
    /**
     * Add a fund, with a $0 funding row in every Budget profile; returns the fund. A goal
     * inside the emergency fund is refused.
     */
    create: savingsProcedure
      .input(savingsGoalInput.superRefine(goalBounds))
      .mutation(({ ctx, input }) =>
        savingFund(ctx.db, input, async (db) => {
          const goal = await db
            .insert(schema.savingsGoals)
            .values(input)
            .returning()
            .then((r) => r[0]!);
          // Funding is per-profile with no shared default — every existing
          // budget profile needs an explicit $0/no-percent row for this new
          // goal (see savings_goal_profile_allocations' table comment).
          const profiles = await listBudgetProfileIds(db);
          if (profiles.length > 0) {
            await db.insert(schema.savingsGoalProfileAllocations).values(
              profiles.map((p) => ({
                goalId: goal.id,
                budgetProfileId: p.id,
                allocationPercent: null,
                monthlyContribution: "0",
              })),
            );
          }
          return goal;
        }),
      ),
    /** Save a fund's fields; a field left out keeps its stored value. A fund that doesn't exist
     *  is refused, and so is nesting the emergency fund or a goal inside it. */
    update: savingsProcedure
      .input(updateInputOf(savingsGoalInput).superRefine(goalBounds))
      .mutation(({ ctx, input: { id, ...data } }) =>
        savingFund(ctx.db, { id, ...data }, async (db) => {
          const updated = await db
            .update(schema.savingsGoals)
            .set(data)
            .where(eq(schema.savingsGoals.id, id))
            .returning()
            .then(firstRow);
          if (!updated)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Savings goal not found",
            });
          return updated;
        }),
      ),
    /** Make a fund the emergency fund, as a Fixed Goal; the fund that was becomes an ordinary
     *  one. Refused for a deactivated fund, one inside another or one that holds goals. */
    setEmergencyFund: savingsProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) => setEmergencyFund(ctx.db, input.id)),
    /** Make the emergency fund an ordinary fund, leaving none. Refused for a fund that isn't
     *  the emergency fund. */
    clearEmergencyFund: savingsProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) => clearEmergencyFund(ctx.db, input.id)),
    /** Delete a fund; its sub-funds become top-level. */
    delete: savingsProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) => deleteSavingsGoal(ctx.db, input.id)),
  }),
};
