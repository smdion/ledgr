import { eq, asc } from "drizzle-orm";
import { z } from "zod/v4";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
  getSessionUserLabel,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { zDecimal, zId, zYear } from "@/lib/utils/zod-fields";
import { firstRow } from "@/lib/utils/first-row";
import { writtenRow } from "@/server/data/written-row";
import { accountCategoryEnum } from "@/lib/config/account-types";
import { decumulationOverrideArraySchema } from "@/lib/pure/engine/types";
import { accumulationOverrideArraySchema } from "@/server/services/projection/projection-run";
import { editableSavedSet } from "@/server/services/projection/saved-override-rows";
import {
  storedSet,
  storeSet,
} from "@/server/services/projection/saved-override-store";
import {
  createSalaryChange,
  updateSalaryChange,
} from "@/server/services/profiles/salary-changes";

const salaryBounds = fitsColumnsOf(schema.retirementSalaryOverrides);
const budgetBounds = fitsColumnsOf(schema.retirementBudgetChanges);

type NamedTarget = {
  targetAccountName?: string;
  targetPerformanceAccountId?: number | null;
};

/** A saved lump sum or event that names its account carries the id key
 *  (null: no single account matched): tag 0023's gate (`withTarget`) picks
 *  one for a keyless name on restore. A stored keyless one still reads. */
function refuseUnkeyedNames(
  entries: readonly NamedTarget[] | undefined,
  path: PropertyKey[],
  check: z.RefinementCtx,
) {
  entries?.forEach((entry, i) => {
    if (
      entry.targetAccountName &&
      entry.targetPerformanceAccountId === undefined
    )
      check.addIssue({
        code: "custom",
        path: [...path, i, "targetPerformanceAccountId"],
        message:
          "This lump sum names an account without its id, so it isn't saved. Choose its account again.",
      });
  });
}

const keyedLumpSums = (
  rows: readonly { lumpSums?: readonly NamedTarget[] }[],
  check: z.RefinementCtx,
) =>
  rows.forEach((row, i) =>
    refuseUnkeyedNames(row.lumpSums, [i, "lumpSums"], check),
  );

/** What each kind's save takes: the projection's override shapes and the
 *  Brokerage page's planned events (built on call: the account types are
 *  read at call time), each named target keyed. */
function savedSetShape(kind: "accumulation" | "decumulation" | "brokerage") {
  if (kind === "accumulation")
    return accumulationOverrideArraySchema.superRefine(keyedLumpSums);
  if (kind === "decumulation")
    return decumulationOverrideArraySchema.superRefine(keyedLumpSums);
  return z
    .array(
      z.object({
        id: z.string(),
        year: z.string(),
        amount: z.string(),
        targetAccount: z.enum(accountCategoryEnum()),
        targetAccountName: z.string(),
        targetOwnerName: z.string(),
        targetPerformanceAccountId: zId.nullable().optional(),
        targetOwnerPersonId: zId.nullable().optional(),
        taxType: z.enum(["traditional", "roth", ""]),
        label: z.string(),
      }),
    )
    .superRefine((events, check) => refuseUnkeyedNames(events, [], check));
}

/** Which saved set: a Retirement Profile's changes of one kind, or the household's planned
 *  Brokerage events. */
const savedSetInput = z.discriminatedUnion("overrideType", [
  z.object({
    overrideType: z.enum(["accumulation", "decumulation"]),
    profileId: zId,
  }),
  z.object({ overrideType: z.literal("brokerage") }),
]);

export const overrideProcedures = {
  retirementSalaryOverrides: createTRPCRouter({
    /**
     * Every Retirement Profile's salary changes by year (a person's salary for a projection
     * year), by profile, then year.
     */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.retirementSalaryOverrides)
        .orderBy(
          asc(schema.retirementSalaryOverrides.profileId),
          asc(schema.retirementSalaryOverrides.projectionYear),
        ),
    ),
    create: adminProcedure
      .input(
        z
          .object({
            profileId: zId,
            personId: zId,
            projectionYear: zYear,
            overrideSalary: zDecimal,
            contributionProfileId: zId.nullable().optional(),
            salaryProfileId: zId.nullable().optional(),
            notes: z.string().nullable().optional(),
          })
          .superRefine(salaryBounds),
      )
      .mutation(({ ctx, input }) =>
        createSalaryChange(ctx.db, input, getSessionUserLabel(ctx.session)),
      ),
    update: adminProcedure
      .input(
        z
          .object({
            id: zId,
            personId: zId,
            projectionYear: zYear,
            overrideSalary: zDecimal,
            contributionProfileId: zId.nullable().optional(),
            salaryProfileId: zId.nullable().optional(),
            notes: z.string().nullable().optional(),
          })
          .superRefine(salaryBounds),
      )
      .mutation(({ ctx, input: { id, ...change } }) =>
        updateSalaryChange(
          ctx.db,
          id,
          change,
          getSessionUserLabel(ctx.session),
        ),
      ),
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        ctx.db
          .delete(schema.retirementSalaryOverrides)
          .where(eq(schema.retirementSalaryOverrides.id, input.id)),
      ),
  }),

  retirementBudgetChanges: createTRPCRouter({
    /**
     * Every Retirement Profile's Retirement budget changes (a monthly amount
     * for a projection year), by profile, then year.
     */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.retirementBudgetChanges)
        .orderBy(
          asc(schema.retirementBudgetChanges.profileId),
          asc(schema.retirementBudgetChanges.projectionYear),
        ),
    ),
    create: adminProcedure
      .input(
        z
          .object({
            profileId: zId,
            projectionYear: zYear,
            overrideMonthlyBudget: zDecimal,
            notes: z.string().nullable().optional(),
          })
          .superRefine(budgetBounds),
      )
      .mutation(({ ctx, input }) =>
        ctx.db
          .insert(schema.retirementBudgetChanges)
          .values({ ...input, createdBy: getSessionUserLabel(ctx.session) })
          .returning()
          .then(firstRow),
      ),
    update: adminProcedure
      .input(
        z
          .object({
            id: zId,
            projectionYear: zYear,
            overrideMonthlyBudget: zDecimal,
            notes: z.string().nullable().optional(),
          })
          .superRefine(budgetBounds),
      )
      .mutation(({ ctx, input: { id, ...data } }) =>
        ctx.db
          .update(schema.retirementBudgetChanges)
          .set({ ...data, updatedBy: getSessionUserLabel(ctx.session) })
          .where(eq(schema.retirementBudgetChanges.id, id))
          .returning()
          .then(writtenRow("Retirement budget change")),
      ),
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        ctx.db
          .delete(schema.retirementBudgetChanges)
          .where(eq(schema.retirementBudgetChanges.id, input.id)),
      ),
  }),

  projectionOverrides: createTRPCRouter({
    /**
     * A Retirement Profile's saved changes by year of one kind (accumulation or decumulation),
     * or the household's planned Brokerage events; [] when none. An account type this version
     * doesn't know is left out (`editableSavedSet`).
     */
    get: protectedProcedure
      .input(savedSetInput)
      .query(
        async ({ ctx, input }) =>
          editableSavedSet(input.overrideType, await storedSet(ctx.db, input))
            .rows,
      ),
    /**
     * What `get` leaves out of a saved set: a note per account type this version doesn't know
     * (with each lump sum's or planned event's amount).
     */
    listUnknownTypeNotes: protectedProcedure
      .input(savedSetInput)
      .query(
        async ({ ctx, input }) =>
          editableSavedSet(input.overrideType, await storedSet(ctx.db, input))
            .unknownTypeNotes,
      ),
    /**
     * Replace one saved set (`get`); a set its kind's shape refuses is refused.
     * Stored entries for unknown account types are kept (`storeSet`); the notes name any a
     * deleted row took.
     */
    save: adminProcedure
      .input(
        savedSetInput
          .and(
            z.object({
              overrides: z.array(z.record(z.string(), z.unknown())),
            }),
          )
          .superRefine(({ overrideType, overrides }, check) => {
            const refused = savedSetShape(overrideType).safeParse(overrides);
            for (const issue of refused.error?.issues ?? [])
              check.addIssue({
                code: "custom",
                path: ["overrides", ...issue.path],
                message: issue.message,
              });
          }),
      )
      .mutation(async ({ ctx, input: { overrides, ...set } }) => {
        const { row, unknownTypeNotes } = await storeSet(
          ctx.db,
          getSessionUserLabel(ctx.session),
          set,
          overrides,
        );
        return { ...row, unknownTypeNotes };
      }),
    /**
     * Delete one saved set (`get`); the Brokerage page's events to an account type this version
     * doesn't know stay (`storeSet`).
     */
    clear: adminProcedure
      .input(savedSetInput)
      .mutation(async ({ ctx, input }) => {
        const { unknownTypeNotes } = await storeSet(
          ctx.db,
          getSessionUserLabel(ctx.session),
          input,
          [],
          true,
        );
        return { unknownTypeNotes };
      }),
  }),
};
