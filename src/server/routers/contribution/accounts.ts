import type { ContribRowPatch } from "@/server/services/contributions/caps";
import {
  assertContributionSave,
  assertSavedAccount,
} from "@/server/services/contributions/profile-entry-checks";
import { z } from "zod/v4";
import { TRPCError } from "@trpc/server";
import { eq, and } from "drizzle-orm";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import {
  accountCategoryEnum,
  getAccountTypeConfig,
  parentCategoryEnum,
  parentCategoryFor,
} from "@/lib/config/account-types";
import { categoryForNewAccount } from "@/server/services/household/category-for-new-account";
import type {
  AccountCategory,
  ParentCategory,
} from "@/lib/config/account-types";
import {
  TAX_TREATMENT_VALUES,
  MATCH_TAX_TREATMENT_VALUES,
  EMPLOYER_MATCH_TYPE_VALUES,
  HSA_COVERAGE_TYPE_VALUES,
  ACCOUNT_OWNERSHIP_VALUES,
} from "@/lib/config/enum-values";
import {
  updateInputOf,
  zDecimal,
  zFraction,
  zId,
  zInt4,
} from "@/lib/utils/zod-fields";
import { zMatchFigure } from "@/lib/db/shapes/contribution-write";
import { contributionSubType } from "@/lib/pure/contributions/contribution-sub-type";
import { listContributionAccounts } from "@/server/data/contribution-accounts";
import { dropContributionActiveFields } from "@/server/data/delete-references";
import {
  accountMatchWrite,
  refreshEntryRates,
} from "@/server/services/contributions/match-writes";
import { firstRow } from "@/lib/utils/first-row";
import { writtenRow } from "@/server/data/written-row";
import { definedFields } from "@/lib/utils/defined-fields";
import { personForSave } from "@/server/services/household/person-for-save";
import {
  netPayInputChanged,
  renewedAfter,
} from "@/server/services/paycheck/net-pay-renewal";

// No contributionMethod/contributionValue: an account is structural; the amount and
// method are always a Contribution Profile's active-field entry (contributionProfile.update).
export const contributionAccountInput = z.object({
  jobId: zId.nullable().optional(),
  personId: zId.nullable(),
  accountType: z.enum(accountCategoryEnum()),
  subType: z.string().nullable().optional(),
  label: z.string().nullable().optional(),
  /** Read only for a type that asks (parentCategoryFor), and a linked performance account's wins.
   *  Omitted: a new account is refused; an edit keeps the stored one. */
  parentCategory: z.enum(parentCategoryEnum()).optional(),
  taxTreatment: z.enum(TAX_TREATMENT_VALUES),
  employerMatchType: z.enum(EMPLOYER_MATCH_TYPE_VALUES),
  employerMatchValue: zMatchFigure.nullable().optional(),
  // A percent match as a fraction (0.5 = 50%); the value follows it.
  employerMatchRate: zMatchFigure.nullable().optional(),
  // A fraction of pay (0.06 = 6%); the form converts the percent typed.
  employerMaxMatchPct: zFraction.nullable().optional(),
  employerMatchTaxTreatment: z
    .enum(MATCH_TAX_TREATMENT_VALUES)
    .default("pre_tax"),
  hsaCoverageType: z.enum(HSA_COVERAGE_TYPE_VALUES).nullable().optional(),
  autoMaximize: z.boolean().default(false),
  isActive: z.boolean().default(true),
  ownership: z.enum(ACCOUNT_OWNERSHIP_VALUES).default("individual"),
  performanceAccountId: zId.nullable().optional(),
  targetAnnual: zDecimal.nullable().optional(),
  allocationPriority: zInt4.default(0),
  notes: z.string().nullable().optional(),
  isPayrollDeducted: z.boolean().nullable().optional(),
  priorYearContribAmount: zDecimal.optional(),
});
const accountBounds = fitsColumnsOf(schema.contributionAccounts);
const savedAccount = "this contribution account";

/** What a contribution takes from the tracked account it is linked to; undefined when none. */
async function trackedAccount(db: DbOrTx, id: number | null | undefined) {
  if (!id) return undefined;
  const p = schema.performanceAccounts;
  const [master] = await db
    .select({ parentCategory: p.parentCategory, subType: p.subType })
    .from(p)
    .where(eq(p.id, id));
  return master;
}

export const contributionAccountsProcedures = {
  accounts: createTRPCRouter({
    /** Every contribution account, by person (joint first), then id: the
     *  same order on both databases, and after any edit. */
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await listContributionAccounts(ctx.db);
      const joint = rows.filter((r) => r.personId === null);
      const owned = rows.filter((r) => r.personId !== null);
      return [
        ...joint,
        ...owned.sort((a, b) => a.personId! - b.personId!), // stable: id order stays
      ];
    }),
    /**
     * Add a contribution account. Linked to a performance account, it takes that parent category,
     * and each supported tax treatment without an account there gets an inactive one. Returns it.
     */
    create: adminProcedure
      .input(contributionAccountInput.superRefine(accountBounds))
      .mutation(async ({ ctx, input }) => {
        assertSavedAccount({ ...input, jobId: input.jobId ?? null });
        await personForSave(ctx.db, { sent: input.personId }, savedAccount);
        // Where the type asks, a linked master account's category wins over the one sent.
        const master = await trackedAccount(ctx.db, input.performanceAccountId);
        const resolvedParentCategory = categoryForNewAccount(
          input.accountType,
          (master?.parentCategory as "Retirement" | "Portfolio" | undefined) ??
            input.parentCategory,
        );
        const match = accountMatchWrite(
          {
            accountType: input.accountType,
            subType: contributionSubType(input, master?.subType),
          },
          input.employerMatchType,
          input,
          null,
        );
        // One transaction: a failed add leaves nothing for a retry to double.
        const created = await ctx.db.transaction(async (tx) => {
          const account = await tx
            .insert(schema.contributionAccounts)
            .values({
              ...input,
              ...match,
              parentCategory: resolvedParentCategory,
            })
            .returning()
            .then(writtenRow("Contribution account"));

          // Auto-create inactive stubs for other supported tax treatments
          // so the UI always shows the full account structure
          if (input.performanceAccountId) {
            const cfg = getAccountTypeConfig(input.accountType);
            const existingTreatments = await tx
              .select({
                taxTreatment: schema.contributionAccounts.taxTreatment,
              })
              .from(schema.contributionAccounts)
              .where(
                and(
                  eq(
                    schema.contributionAccounts.performanceAccountId,
                    input.performanceAccountId,
                  ),
                ),
              );
            const existingSet = new Set<string>(
              existingTreatments.map((r) => r.taxTreatment),
            );
            const missing = cfg.supportedTaxTreatments.filter(
              (t) => !existingSet.has(t),
            );

            if (missing.length > 0) {
              await tx.insert(schema.contributionAccounts).values(
                missing.map((taxTreatment) => ({
                  personId: input.personId,
                  jobId: input.jobId ?? null,
                  accountType: input.accountType,
                  parentCategory: resolvedParentCategory,
                  taxTreatment: taxTreatment as
                    "pre_tax" | "tax_free" | "after_tax" | "hsa",
                  employerMatchType: "none" as const,
                  isActive: false,
                  ownership: input.ownership,
                  performanceAccountId: input.performanceAccountId,
                })),
              );
            }
          }
          return account;
        });

        await netPayInputChanged(ctx);
        return created;
      }),
    /**
     * Refused over an IRS limit or with a prior-year amount its type can't hold. A field left out
     * keeps its stored value; a linked performance account sets the parent category. Contribution
     * Profile entries follow a match-type change.
     */
    update: adminProcedure
      .input(updateInputOf(contributionAccountInput).superRefine(accountBounds))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const stored = await ctx.db
          .select({
            performanceAccountId:
              schema.contributionAccounts.performanceAccountId,
            employerMatchValue: schema.contributionAccounts.employerMatchValue,
            employerMatchRate: schema.contributionAccounts.employerMatchRate,
            employerMatchType: schema.contributionAccounts.employerMatchType,
            subType: schema.contributionAccounts.subType,
            personId: schema.contributionAccounts.personId,
            jobId: schema.contributionAccounts.jobId,
            isPayrollDeducted: schema.contributionAccounts.isPayrollDeducted,
            ownership: schema.contributionAccounts.ownership,
          })
          .from(schema.contributionAccounts)
          .where(eq(schema.contributionAccounts.id, id))
          .then(firstRow);
        if (!stored)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Contribution account not found",
          });
        // Validate priorYearContribAmount only allowed for eligible account types
        if (
          data.priorYearContribAmount !== undefined &&
          Number(data.priorYearContribAmount) > 0
        ) {
          const cfg = getAccountTypeConfig(data.accountType);
          if (!cfg.supportsPriorYearContrib) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `Prior-year contributions are not supported for ${data.accountType} accounts`,
            });
          }
        }

        const sent = definedFields(data);
        assertSavedAccount({ ...stored, ...sent });
        const person = { sent: data.personId, stored: stored.personId };
        await personForSave(ctx.db, person, savedAccount);
        // The incoming performanceAccountId, else the row's.
        const perfAccountId =
          data.performanceAccountId !== undefined
            ? data.performanceAccountId
            : stored.performanceAccountId;
        const master = await trackedAccount(ctx.db, perfAccountId);
        const countedSubType = contributionSubType(
          { ...stored, ...sent },
          master?.subType,
        );
        const resolvedData = {
          ...sent,
          ...accountMatchWrite(
            { accountType: data.accountType, subType: countedSubType },
            data.employerMatchType,
            data,
            stored,
          ),
        };
        // The type's own, else the linked account's, else the one sent; with none, the row's stays.
        const parentCategory = parentCategoryFor(
          data.accountType,
          (master?.parentCategory as ParentCategory | undefined) ??
            sent.parentCategory,
        );
        if (parentCategory) resolvedData.parentCategory = parentCategory;

        // A change to the account itself (type, owner, coverage, job,
        // bonus or payroll election) can push its contribution over the
        // IRS limit, or add a matched split to a profile — refused. The
        // checks read the sub-type the row counts by, as every read does.
        const rowAfter = { ...resolvedData, subType: countedSubType };
        await assertContributionSave(
          ctx.db,
          {
            profileId: null,
            rowsAfter: new Map([[id, rowAfter as ContribRowPatch]]),
            touched: [id],
          },
          ctx.scope.asOf,
        );
        const saved = await ctx.db.transaction(async (tx) => {
          const updated = await tx
            .update(schema.contributionAccounts)
            .set(resolvedData)
            .where(eq(schema.contributionAccounts.id, id))
            .returning()
            .then(writtenRow("Contribution account"));
          await refreshEntryRates(tx, id, stored, updated);
          return updated;
        });
        await netPayInputChanged(ctx);
        return saved;
      }),
    /**
     * Toggle isActive alone, for editors that lack the full account shape. Not
     * profile-owned: the flag gates the account out of computeSummary before profiles resolve.
     */
    setActive: adminProcedure
      .input(z.object({ id: zId, isActive: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        // Turning an account back on brings its contribution back — refused
        // if that puts it over its IRS limit or adds a matched split.
        if (input.isActive)
          await assertContributionSave(
            ctx.db,
            {
              profileId: null,
              rowsAfter: new Map([[input.id, { isActive: true }]]),
              touched: [input.id],
            },
            ctx.scope.asOf,
          );
        return renewedAfter(
          ctx,
          ctx.db
            .update(schema.contributionAccounts)
            .set({ isActive: input.isActive })
            .where(eq(schema.contributionAccounts.id, input.id))
            .returning()
            .then(writtenRow("Contribution account")),
        );
      }),
    /**
     * Record last year's contribution (stamped last year); refused for a type that can't hold one.
     */
    setPriorYearAmount: adminProcedure
      .input(
        z
          .object({
            id: zId,
            priorYearContribAmount: zDecimal,
          })
          .superRefine(accountBounds),
      )
      .mutation(async ({ ctx, input }) => {
        // Look up the account type to validate eligibility
        const [row] = await ctx.db
          .select({ accountType: schema.contributionAccounts.accountType })
          .from(schema.contributionAccounts)
          .where(eq(schema.contributionAccounts.id, input.id));
        if (!row)
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Contribution account not found",
          });
        const cfg = getAccountTypeConfig(row.accountType as AccountCategory);
        if (!cfg.supportsPriorYearContrib) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Prior-year contributions are not supported for ${row.accountType} accounts`,
          });
        }
        const priorYear = ctx.scope.asOf.getFullYear() - 1;
        return ctx.db
          .update(schema.contributionAccounts)
          .set({
            priorYearContribAmount: input.priorYearContribAmount,
            priorYearContribYear: priorYear,
          })
          .where(eq(schema.contributionAccounts.id, input.id))
          .returning()
          .then(writtenRow("Contribution account"));
      }),
    /**
     * Delete a contribution account and its entry in every Contribution Profile.
     */
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        renewedAfter(
          ctx,
          ctx.db.transaction(async (tx) => {
            await tx
              .delete(schema.contributionAccounts)
              .where(eq(schema.contributionAccounts.id, input.id));
            await dropContributionActiveFields(
              tx,
              "contributionAccounts",
              input.id,
            );
          }),
        ),
      ),
  }),
};
