import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { countRows } from "@/lib/db/compat";
import { canDeletePerformanceAccount } from "@/lib/pure/household/profiles";
import { buildAccountLabel } from "@/lib/utils/format";
import {
  categoriesThatAskParent,
  isRetirementParent,
  parentCategoryFor,
  tracksCostBasis,
} from "@/lib/config/account-types";
import { contributionScalingFor } from "@/lib/config/contribution-scaling";
import { accountTypeToPerformanceCategory } from "@/lib/config/display-labels";
import {
  forgetCategoryReturns,
  recordsReplaceHistory,
} from "@/server/services/performance/history-edits";
import {
  accountBounds,
  createPerformanceAccount,
  performanceAccountInput,
} from "@/server/services/performance/create-account";
import {
  updateInputOf,
  zId,
  zNonNegativeDecimal,
} from "@/lib/utils/zod-fields";
import { dropMappingsTo } from "@/server/data/delete-references";
import {
  listPerformanceAccounts,
  listTrackedAccounts,
} from "@/server/data/account-names";
import { yearRecordLabel } from "@/lib/pure/investments/year-records";
import { removeUntypedRecordsOf } from "@/server/services/performance/year-records";
import { writtenRow } from "@/server/data/written-row";
import { stampPerformanceUpdated } from "@/server/services/performance/last-updated";
import { refuseNewMatchedSiblings } from "@/server/services/contributions/profile-entry-checks";
import { personForUpdate } from "@/server/services/household/person-for-update";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";

export const accountProcedures = {
  updateCostBasis: adminProcedure
    .input(
      z
        .object({
          performanceAccountId: zId,
          costBasis: zNonNegativeDecimal,
        })
        .superRefine(accountBounds),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(schema.performanceAccounts)
        .set({ costBasis: input.costBasis })
        .where(eq(schema.performanceAccounts.id, input.performanceAccountId))
        .returning()
        .then(writtenRow("Account"));
      return { ok: true };
    }),

  // ---------------------------------------------------------------------------
  // Performance account CRUD
  // ---------------------------------------------------------------------------

  performanceAccounts: createTRPCRouter({
    /** Every performance account, in display order, with its owner from its parts. */
    list: protectedProcedure.query(({ ctx }) => listTrackedAccounts(ctx.scope)),
    /**
     * Add a performance account, its label built from owner, type and institution; returns it.
     */
    create: adminProcedure
      .input(performanceAccountInput.superRefine(accountBounds))
      .mutation(({ ctx, input }) => createPerformanceAccount(ctx.db, input)),
    /**
     * Save an account; its label, owner and category carry to its year rows and linked accounts,
     * year totals follow, and an ineligible one is cleared as the unspent-RMD account.
     */
    update: adminProcedure
      .input(updateInputOf(performanceAccountInput).superRefine(accountBounds))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const owner = await personForUpdate(
          ctx.db,
          schema.performanceAccounts,
          id,
          data.ownerPersonId,
          "this account",
        );
        // The label names the owner; a joint account's says "Joint".
        const ownerName =
          data.ownershipType === "joint" ? JOINT_OWNER_LABEL : owner;
        const accountLabel = buildAccountLabel({
          ownerName,
          accountType: data.accountType,
          subType: data.subType ?? null,
          label: data.label ?? null,
          institution: data.institution,
        });
        // Wrap entire cascade in a transaction for atomicity
        return await ctx.db.transaction(async (tx) => {
          // A new type moves the account's money to another category, in every
          // year it has a record.
          const records = await tx
            .select()
            .from(schema.accountPerformance)
            .where(eq(schema.accountPerformance.performanceAccountId, id));
          const typeBefore = (await listPerformanceAccounts(tx)).find(
            (a) => a.id === id,
          )?.accountType;
          const movesCategory =
            accountTypeToPerformanceCategory(typeBefore ?? null) !==
            accountTypeToPerformanceCategory(data.accountType);
          if (movesCategory) await forgetCategoryReturns(tx, records);

          // 1. Update the master record
          const updated = await tx
            .update(schema.performanceAccounts)
            .set({
              ...data,
              // Left out, the edit keeps what's stored.
              ...(data.contributionScaling && {
                contributionScaling: contributionScalingFor(
                  data.accountType,
                  data.contributionScaling,
                ),
              }),
              accountLabel,
              // A brokerage that becomes an IRA takes the IRA's category.
              parentCategory: parentCategoryFor(
                data.accountType,
                data.parentCategory,
              ),
              ownerPersonId: data.ownerPersonId ?? null,
              subType: data.subType ?? null,
              label: data.label ?? null,
            })
            .where(eq(schema.performanceAccounts.id, id))
            .returning()
            .then(writtenRow("Account"));

          // 2. Cascade denormalized fields to accountPerformance rows
          await tx
            .update(schema.accountPerformance)
            .set({
              institution: updated.institution,
              accountLabel: yearRecordLabel(
                updated,
                await listPerformanceAccounts(tx),
              ),
              ownerPersonId: updated.ownerPersonId,
              parentCategory: updated.parentCategory,
            })
            .where(eq(schema.accountPerformance.performanceAccountId, id));

          // 3. Cascade parentCategory to linked contributionAccounts,
          // refused if that adds a matched split to a Contribution Profile.
          // Here and in step 4, a row whose own type settles it keeps its own
          // (parentCategoryFor).
          const linkedContributions = and(
            eq(schema.contributionAccounts.performanceAccountId, id),
            inArray(
              schema.contributionAccounts.accountType,
              categoriesThatAskParent(),
            ),
          );
          const linked = await tx
            .select({ id: schema.contributionAccounts.id })
            .from(schema.contributionAccounts)
            .where(linkedContributions);
          const moved = { parentCategory: updated.parentCategory };
          await refuseNewMatchedSiblings(tx, {
            rowsAfter: new Map(linked.map((c) => [c.id, moved])),
          });
          await tx
            .update(schema.contributionAccounts)
            .set(moved)
            .where(linkedContributions);

          // 4. Cascade parentCategory to linked portfolioAccounts
          await tx
            .update(schema.portfolioAccounts)
            .set(moved)
            .where(
              and(
                eq(schema.portfolioAccounts.performanceAccountId, id),
                inArray(
                  schema.portfolioAccounts.accountType,
                  categoriesThatAskParent(),
                ),
              ),
            );

          // 5. An account that stops being an active Retirement brokerage
          // stops being the unspent-RMD account in every Retirement Profile
          // (left set, the old pick would quietly return if it changed back).
          if (
            !updated.isActive ||
            !tracksCostBasis(updated.accountType) ||
            !isRetirementParent(updated.parentCategory)
          )
            await tx
              .update(schema.retirementSettings)
              .set({ rmdExcessTargetPerformanceAccountId: null })
              .where(
                eq(
                  schema.retirementSettings.rmdExcessTargetPerformanceAccountId,
                  id,
                ),
              );

          // 6. The category it joined, in each of its years
          if (movesCategory) {
            await forgetCategoryReturns(tx, records);
            await recordsReplaceHistory(
              tx,
              records.map((r) => r.year),
            );
          }

          // 7. Stamp performance_last_updated for cache invalidation
          await stampPerformanceUpdated(tx);

          return updated;
        });
      }),
    /**
     * Refused while it has holding periods or a year record that is closed or typed into; its other
     * records go with it. Linked contribution and snapshot accounts are unlinked, and its budget-API mappings dropped.
     */
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        await ctx.db.transaction(async (tx) => {
          // Both FKs are RESTRICT: refused in words before the database refuses.
          const recordCount = await removeUntypedRecordsOf(tx, input.id);
          const periodCountRows = await tx
            .select({ count: sql<number>`count(*)` })
            .from(schema.holdingPeriods)
            .where(eq(schema.holdingPeriods.performanceAccountId, input.id));
          const deleteCheck = canDeletePerformanceAccount(
            recordCount,
            countRows(periodCountRows),
          );
          if (!deleteCheck.allowed) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: deleteCheck.reason!,
            });
          }

          // contributionAccounts and portfolioAccounts use SET NULL — they'll
          // be unlinked; its budget-API mappings live in JSON and go here.
          await dropMappingsTo(tx, { performanceAccountId: input.id });
          await tx
            .delete(schema.performanceAccounts)
            .where(eq(schema.performanceAccounts.id, input.id));
        });
        return { ok: true };
      }),
  }),
};
