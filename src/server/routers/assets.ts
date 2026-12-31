/** Asset management router covering home improvements, other assets, year-end history, and historical notes with API sync status. */
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { zId, zMoneyNumber, zYear } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../trpc";
import * as schema from "@/lib/db/schema";
import { upsertHistoricalNote } from "@/server/data/historical-notes";
import { zHome } from "@/lib/pure/net-worth/home.schema";
import { zYearEndTargeting } from "@/lib/pure/net-worth/year-end-targeting.schema";
import { getHome, removeHome, saveHome } from "@/server/data/homes";
import { dropMappingsTo } from "@/server/data/delete-references";
import { getNetWorthRowOfYear } from "@/server/data/net-worth-rows";
import { getPropertyTaxList } from "@/server/data/property-tax-list";
import { writtenRow } from "@/server/data/written-row";
import { computeAssetSummary } from "@/server/services/net-worth/year-assets";

export const assetsRouter = createTRPCRouter({
  /** Current assets and year-over-year history, with each item's API sync
   *  status (the sync badges). */
  computeSummary: protectedProcedure
    .input(zYearEndTargeting)
    .query(({ ctx, input }) => computeAssetSummary(ctx, input)),

  /** The household's home: its purchase price and estimated value. Null with none entered. */
  getHome: protectedProcedure.query(({ ctx }) => getHome(ctx.db)),

  /** Enter or change the household's one home. */
  saveHome: adminProcedure.input(zHome).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction((tx) => saveHome(tx, input));
    return { ok: true };
  }),

  /** Remove the home and the budget-app link to its value. */
  removeHome: adminProcedure.mutation(async ({ ctx }) => {
    await ctx.db.transaction((tx) => removeHome(tx));
    return { ok: true };
  }),

  /** Update the cash on a net_worth_annual row. */
  updateAsset: adminProcedure
    .input(
      z.object({
        year: zYear,
        fields: z.object({ cash: zMoneyNumber.optional() }),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { year, fields } = input;

      const row = await getNetWorthRowOfYear(ctx.db, year);
      if (!row) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `No year-end history found for ${year}.`,
        });
      }

      const updates: Record<string, string> = {};
      for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined /* superjson keeps a key sent as undefined */) {
          updates[key] = String(value);
        }
      }

      if (Object.keys(updates).length === 0) return { ok: true };

      await ctx.db
        .update(schema.netWorthAnnual)
        .set(updates)
        .where(eq(schema.netWorthAnnual.id, row.id));

      return { ok: true };
    }),

  addHomeImprovement: adminProcedure
    .input(
      z.object({
        year: zYear,
        description: z.string().min(1),
        cost: zMoneyNumber,
        note: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db.insert(schema.homeImprovementItems).values({
        year: input.year,
        description: input.description,
        cost: String(input.cost),
        note: input.note ?? null,
      });
      return { ok: true };
    }),

  updateHomeImprovement: adminProcedure
    .input(
      z.object({
        id: zId,
        description: z.string().min(1).optional(),
        cost: zMoneyNumber.optional(),
        note: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const updates: Record<string, string | null> = {};
      if (input.description !== undefined)
        updates.description = input.description;
      if (input.cost !== undefined) updates.cost = String(input.cost);
      if (input.note !== undefined) updates.note = input.note || null;
      if (Object.keys(updates).length > 0) {
        await ctx.db
          .update(schema.homeImprovementItems)
          .set(updates)
          .where(eq(schema.homeImprovementItems.id, input.id))
          .returning()
          .then(writtenRow("Home improvement"));
      }
      return { ok: true };
    }),

  deleteHomeImprovement: adminProcedure
    .input(z.object({ id: zId }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(schema.homeImprovementItems)
        .where(eq(schema.homeImprovementItems.id, input.id));
      return { ok: true };
    }),

  /** Set an other asset's value for a year, keyed by name and year. */
  upsertOtherAsset: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        year: zYear,
        value: zMoneyNumber,
        note: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .insert(schema.otherAssetItems)
        .values({
          name: input.name,
          year: input.year,
          value: String(input.value),
          note: input.note ?? null,
        })
        .onConflictDoUpdate({
          target: [schema.otherAssetItems.name, schema.otherAssetItems.year],
          set: {
            value: String(input.value),
            note: input.note ?? null,
          },
        });
      return { ok: true };
    }),

  /** Delete an other asset and the budget-API mappings that point at it. */
  deleteOtherAsset: adminProcedure
    .input(z.object({ id: zId }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        await dropMappingsTo(tx, { assetId: input.id });
        await tx
          .delete(schema.otherAssetItems)
          .where(eq(schema.otherAssetItems.id, input.id));
      });
      return { ok: true };
    }),

  // --- Property Taxes ---

  /** Property taxes by year, newest first, one row a year: a year with no stored row shows year-end history's figure (no id). */
  listPropertyTaxes: protectedProcedure.query(({ ctx }) =>
    getPropertyTaxList(ctx.db),
  ),

  /** Set a year's property tax. A year already in the list is replaced only by an edit of it (`replace`). */
  upsertPropertyTax: adminProcedure
    .input(
      z.object({
        year: zYear,
        replace: z.boolean().optional(),
        assessedValue: zMoneyNumber.nullable().optional(),
        taxAmount: zMoneyNumber,
        note: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { year } = input;
      const values = {
        assessedValue:
          input.assessedValue != null ? String(input.assessedValue) : null,
        taxAmount: String(input.taxAmount),
        note: input.note ?? null,
      };
      const insert = ctx.db
        .insert(schema.propertyTaxes)
        .values({ year, ...values });
      if (input.replace) {
        await insert.onConflictDoUpdate({
          target: schema.propertyTaxes.year,
          set: values,
        });
        return { ok: true };
      }
      if ((await getPropertyTaxList(ctx.db)).some((t) => t.year === year))
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `${year} is already in the list. Click its row to change it.`,
        });
      await insert;
      return { ok: true };
    }),

  deletePropertyTax: adminProcedure
    .input(z.object({ id: zId }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(schema.propertyTaxes)
        .where(eq(schema.propertyTaxes.id, input.id));
      return { ok: true };
    }),

  // --- Notes ---

  /** Save the note on one year's field; a blank note deletes it. */
  upsertNote: adminProcedure
    .input(
      z.object({
        year: zYear,
        field: z.string().min(1),
        note: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await upsertHistoricalNote(ctx.db, input);
      return { ok: true };
    }),
});
