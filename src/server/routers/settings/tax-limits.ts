import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { eq, asc } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
  adminProcedure,
} from "../../trpc";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { zNonNegativeDecimalFor } from "@/lib/db/column-bounds";
import {
  irmaaBracketsWriteSchema,
  ltcgBracketsWriteSchema,
  taxBracketsWriteSchema,
} from "@/lib/db/shapes/tax-bracket-write";
import { withContinuityWarning } from "@/lib/pure/tax/withholding-continuity";
import { reconcileReferenceData } from "@/lib/db/migrate/reference-data";
import { isTaxLimitKey, taxLimitKey } from "@/lib/config/tax-limit-keys";
import { rowsToCopy, taxYearRefusal } from "@/lib/pure/tax/whole-tax-year";
import {
  isUnconfirmedCopy,
  taxDataStatus,
  type CarriedFigure,
} from "@/lib/pure/tax/data-status";
import { pendingUpdate } from "./tax-data-sync";
import { adminTaxTableProcedure } from "./_shared";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { writtenRow } from "@/server/data/written-row";
import { writeStamp } from "@/lib/utils/clock";
import {
  SHIPPED_KEY,
  editProvenance,
  isShipped,
  keyText,
  refuseShippedDelete,
  shippedData,
} from "@/server/services/tax/figure-provenance";

const yearInput = z.object({ year: z.number().int().min(2000).max(2100) });

// --- Procedures ---

/** The four yearly tables: a tax year is a row set in each. */
const YEARLY_TABLES = {
  contribution_limits: schema.contributionLimits,
  tax_brackets: schema.taxBrackets,
  ltcg_brackets: schema.ltcgBrackets,
  irmaa_brackets: schema.irmaaBrackets,
} as const;
type YearlyTable = keyof typeof YEARLY_TABLES;
const yearlyTables = Object.entries(YEARLY_TABLES) as [
  YearlyTable,
  (typeof YEARLY_TABLES)[YearlyTable],
][];
const yearlyTableSchema = z.enum(
  Object.keys(YEARLY_TABLES) as [YearlyTable, ...YearlyTable[]],
);

/** A carried figure's name, as the checklist shows it. */
function carriedName(table: YearlyTable, row: Record<string, unknown>) {
  if (table === "contribution_limits")
    return taxLimitKey(String(row.limitType))?.label ?? String(row.limitType);
  const status = String(row.filingStatus);
  if (table === "tax_brackets")
    return `${status} withholding${row.w4Checkbox ? " (W-4 box 2(c))" : ""}`;
  return status;
}

/** The one check when a tax year is saved: refuses, naming the missing figure, unless `year` is
 *  whole. Call it last in the save's transaction, which the refusal undoes. */
async function requireWholeYear(tx: DbOrTx, year: number) {
  const of = <T extends (typeof YEARLY_TABLES)[YearlyTable]>(table: T) =>
    eq(table.taxYear, year);
  const { contributionLimits, taxBrackets, ltcgBrackets, irmaaBrackets } =
    schema;
  const message = taxYearRefusal(year, {
    contribution_limits: await tx
      .select()
      .from(contributionLimits)
      .where(of(contributionLimits)),
    tax_brackets: await tx.select().from(taxBrackets).where(of(taxBrackets)),
    ltcg_brackets: await tx.select().from(ltcgBrackets).where(of(ltcgBrackets)),
    irmaa_brackets: await tx
      .select()
      .from(irmaaBrackets)
      .where(of(irmaaBrackets)),
  });
  if (message) throw new TRPCError({ code: "BAD_REQUEST", message });
}

export const taxLimitsProcedures = {
  /** Is the tax data current, and what was carried forward? */
  taxData: createTRPCRouter({
    /** The documents each year's shipped tables cite, linked. */
    listSectionSources: protectedProcedure.query(
      async ({ ctx }) => (await shippedData(ctx.db)).sectionCitations,
    ),
    /** Whether each section's tax data is current (a waiting community update counts) and the unconfirmed carried figures. */
    getStatus: protectedProcedure.query(async ({ ctx }) => {
      const yearsByTable: Partial<Record<YearlyTable, number[]>> = {};
      const carried: CarriedFigure[] = [];
      const carriedRows: {
        table: YearlyTable;
        id: number;
        taxYear: number;
        name: string;
      }[] = [];
      const [tableRows, pending] = await Promise.all([
        Promise.all(
          yearlyTables.map(([, table]) => ctx.db.select().from(table)),
        ),
        pendingUpdate(ctx),
      ]);
      for (const [i, [name]] of yearlyTables.entries()) {
        const rows = tableRows[i] as Record<string, unknown>[];
        yearsByTable[name] = [...new Set(rows.map((r) => Number(r.taxYear)))];
        for (const r of rows.filter(isUnconfirmedCopy)) {
          const figure = {
            table: name,
            taxYear: Number(r.taxYear),
            name: carriedName(name, r),
          };
          carried.push(figure);
          carriedRows.push({ ...figure, id: Number(r.id) });
        }
      }
      const base = taxDataStatus({ yearsByTable, carried }, ctx.scope.asOf);
      const status = pending
        ? {
            ...base,
            needsAttention: true,
            summary: [base.summary, "tax data update to review"]
              .filter(Boolean)
              .join("; "),
          }
        : base;
      return {
        ...status,
        sections: status.sections.map(({ upcoming, ...s }) => ({
          ...s,
          upcoming: upcoming
            ? { year: upcoming.year, due: calendarDateOf(upcoming.due) }
            : null,
        })),
        carriedRows,
      };
    }),
    /** Start a year, or complete one: each figure it lacks is copied from the nearest stored
     *  year (rowsToCopy), carried forward until the real figure ships. */
    addYear: adminTaxTableProcedure
      .input(yearInput)
      .mutation(({ ctx, input: { year } }) =>
        ctx.db.transaction(async (tx) => {
          for (const [name, table] of yearlyTables) {
            const rows = (await tx.select().from(table)) as ({
              taxYear: number;
            } & Record<string, unknown>)[];
            const [, ...cols] = SHIPPED_KEY[name].cols;
            const copies = rowsToCopy(
              // A limit Ledgr doesn't know is no part of a year.
              rows.filter(
                (r) =>
                  !("limitType" in r) || isTaxLimitKey(String(r.limitType)),
              ),
              year,
              (r) => keyText(cols.map((c) => r[c])),
            ).map(
              ({
                id: _id,
                origin: _o,
                sourceVersion: _v,
                confirmedAt: _c,
                ...r
              }) => ({ ...r, taxYear: year, origin: "carried" as const }),
            );
            if (copies.length) await tx.insert(table).values(copies as never);
          }
          await requireWholeYear(tx, year);
        }),
      ),
    /** Delete a year whole, all four tables; refused for a year Ledgr ships (it would come back). */
    deleteYear: adminTaxTableProcedure
      .input(yearInput)
      .mutation(async ({ ctx, input: { year } }) => {
        if ((await shippedData(ctx.db)).years.has(year))
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `The ${year} tax data comes with Ledgr, so it can't be deleted.`,
          });
        await ctx.db.transaction(async (tx) => {
          for (const [, table] of yearlyTables)
            await tx.delete(table).where(eq(table.taxYear, year));
        });
      }),

    /** The household checked a carried figure: it stays carried (the real
     *  figure replaces it when it ships), but needs no more attention. */
    confirm: adminProcedure
      .input(z.object({ table: yearlyTableSchema, id: zId }))
      .mutation(async ({ ctx, input }) => {
        const table = YEARLY_TABLES[input.table];
        await ctx.db
          .update(table)
          .set({ confirmedAt: writeStamp() } as never)
          .where(eq(table.id, input.id))
          .returning({ id: table.id })
          .then(writtenRow("Figure"));
      }),
  }),

  contributionLimits: createTRPCRouter({
    /** Each row says whether Ledgr ships it (Reset to default vs delete). */
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await ctx.db
        .select()
        .from(schema.contributionLimits)
        .orderBy(
          asc(schema.contributionLimits.taxYear),
          asc(schema.contributionLimits.limitType),
        );
      const shipped = await shippedData(ctx.db);
      return rows.map((r) => ({
        ...r,
        shipped: isShipped("contribution_limits", r, shipped),
        /** What Ledgr ships for this figure (null if it doesn't). */
        shippedValue:
          shipped.limitValues.get(keyText([r.taxYear, r.limitType])) ?? null,
        /** The documents Ledgr's figure cites, each with its link. */
        shippedSources:
          shipped.limitCitations.get(keyText([r.taxYear, r.limitType])) ?? [],
      }));
    }),
    /** Saving confirms the figure; a changed value becomes the household's, which shipped updates leave alone. */
    update: adminTaxTableProcedure
      .input(
        z.object({
          id: zId,
          value: zNonNegativeDecimalFor(schema.contributionLimits.value),
          notes: z.string().nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const [before] = await ctx.db
          .select()
          .from(schema.contributionLimits)
          .where(eq(schema.contributionLimits.id, id));
        return ctx.db
          .update(schema.contributionLimits)
          .set({
            ...data,
            ...editProvenance(
              SHIPPED_KEY.contribution_limits,
              before,
              data.value,
            ),
          })
          .where(eq(schema.contributionLimits.id, id))
          .returning()
          .then(writtenRow("Limit"));
      }),
    /** For a stored limit Ledgr doesn't know: refused for a figure Ledgr ships (Reset to default
     *  instead), and for one its year needs (requireWholeYear). */
    delete: adminTaxTableProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const byId = eq(schema.contributionLimits.id, input.id);
        const [row] = await ctx.db
          .select()
          .from(schema.contributionLimits)
          .where(byId);
        if (!row) return;
        await refuseShippedDelete(ctx.db, "contribution_limits", row);
        await ctx.db.transaction(async (tx) => {
          await tx.delete(schema.contributionLimits).where(byId);
          if (isTaxLimitKey(row.limitType))
            await requireWholeYear(tx, row.taxYear);
        });
      }),
    /** Hand a shipped figure back: the reconcile restores the shipped value now and keeps it current. */
    resetToShipped: adminTaxTableProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const [row] = await ctx.db
          .select()
          .from(schema.contributionLimits)
          .where(eq(schema.contributionLimits.id, input.id));
        if (
          !row ||
          !isShipped("contribution_limits", row, await shippedData(ctx.db))
        )
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Ledgr doesn't ship this figure.",
          });
        await ctx.db
          .update(schema.contributionLimits)
          .set({ origin: "seed", sourceVersion: 0, confirmedAt: null })
          .where(eq(schema.contributionLimits.id, input.id));
        await reconcileReferenceData(ctx.db);
      }),
  }),

  taxBrackets: createTRPCRouter({
    /** Every withholding bracket row, each marked whether Ledgr ships it. */
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await ctx.db
        .select()
        .from(schema.taxBrackets)
        .orderBy(
          asc(schema.taxBrackets.taxYear),
          asc(schema.taxBrackets.filingStatus),
          asc(schema.taxBrackets.w4Checkbox),
        );
      const shipped = await shippedData(ctx.db);
      return rows.map((r) => ({
        ...r,
        shipped: isShipped("tax_brackets", r, shipped),
      }));
    }),
    /** Saving confirms the figure; a changed value becomes the household's, which shipped updates leave alone. */
    update: adminTaxTableProcedure
      .input(z.object({ id: zId, brackets: taxBracketsWriteSchema }))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const [before] = await ctx.db
          .select()
          .from(schema.taxBrackets)
          .where(eq(schema.taxBrackets.id, id));
        return ctx.db
          .update(schema.taxBrackets)
          .set({
            ...data,
            ...editProvenance(SHIPPED_KEY.tax_brackets, before, data.brackets),
          })
          .where(eq(schema.taxBrackets.id, id))
          .returning()
          .then(writtenRow("Withholding table"))
          .then(withContinuityWarning);
      }),
    /** Hand a shipped figure back: the reconcile restores the shipped value now and keeps it current. */
    resetToShipped: adminTaxTableProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const [row] = await ctx.db
          .select()
          .from(schema.taxBrackets)
          .where(eq(schema.taxBrackets.id, input.id));
        if (!row || !isShipped("tax_brackets", row, await shippedData(ctx.db)))
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Ledgr doesn't ship this figure.",
          });
        await ctx.db
          .update(schema.taxBrackets)
          .set({ origin: "seed", sourceVersion: 0, confirmedAt: null })
          .where(eq(schema.taxBrackets.id, input.id));
        await reconcileReferenceData(ctx.db);
      }),
  }),

  ltcgBrackets: createTRPCRouter({
    /** Every long-term capital gains bracket row, each marked whether Ledgr ships it. */
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await ctx.db
        .select()
        .from(schema.ltcgBrackets)
        .orderBy(
          asc(schema.ltcgBrackets.taxYear),
          asc(schema.ltcgBrackets.filingStatus),
        );
      const shipped = await shippedData(ctx.db);
      return rows.map((r) => ({
        ...r,
        shipped: isShipped("ltcg_brackets", r, shipped),
      }));
    }),
    /** Saving confirms the figure; a changed value becomes the household's, which shipped updates leave alone. */
    update: adminProcedure
      .input(z.object({ id: zId, brackets: ltcgBracketsWriteSchema }))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const [before] = await ctx.db
          .select()
          .from(schema.ltcgBrackets)
          .where(eq(schema.ltcgBrackets.id, id));
        return ctx.db
          .update(schema.ltcgBrackets)
          .set({
            ...data,
            ...editProvenance(SHIPPED_KEY.ltcg_brackets, before, data.brackets),
          })
          .where(eq(schema.ltcgBrackets.id, id))
          .returning()
          .then(writtenRow("Capital gains table"));
      }),
    /** Hand a shipped figure back: the reconcile restores the shipped value now and keeps it current. */
    resetToShipped: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const [row] = await ctx.db
          .select()
          .from(schema.ltcgBrackets)
          .where(eq(schema.ltcgBrackets.id, input.id));
        if (!row || !isShipped("ltcg_brackets", row, await shippedData(ctx.db)))
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Ledgr doesn't ship this figure.",
          });
        await ctx.db
          .update(schema.ltcgBrackets)
          .set({ origin: "seed", sourceVersion: 0, confirmedAt: null })
          .where(eq(schema.ltcgBrackets.id, input.id));
        await reconcileReferenceData(ctx.db);
      }),
  }),

  irmaaBrackets: createTRPCRouter({
    /** Every IRMAA bracket row, each marked whether Ledgr ships it. */
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await ctx.db
        .select()
        .from(schema.irmaaBrackets)
        .orderBy(
          asc(schema.irmaaBrackets.taxYear),
          asc(schema.irmaaBrackets.filingStatus),
        );
      const shipped = await shippedData(ctx.db);
      return rows.map((r) => ({
        ...r,
        shipped: isShipped("irmaa_brackets", r, shipped),
      }));
    }),
    /** Saving confirms the figure; a changed value becomes the household's, which shipped updates leave alone. */
    update: adminProcedure
      .input(z.object({ id: zId, brackets: irmaaBracketsWriteSchema }))
      .mutation(async ({ ctx, input: { id, ...data } }) => {
        const [before] = await ctx.db
          .select()
          .from(schema.irmaaBrackets)
          .where(eq(schema.irmaaBrackets.id, id));
        return ctx.db
          .update(schema.irmaaBrackets)
          .set({
            ...data,
            ...editProvenance(
              SHIPPED_KEY.irmaa_brackets,
              before,
              data.brackets,
            ),
          })
          .where(eq(schema.irmaaBrackets.id, id))
          .returning()
          .then(writtenRow("Medicare surcharge table"));
      }),
    /** Hand a shipped figure back: the reconcile restores the shipped value now and keeps it current. */
    resetToShipped: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(async ({ ctx, input }) => {
        const [row] = await ctx.db
          .select()
          .from(schema.irmaaBrackets)
          .where(eq(schema.irmaaBrackets.id, input.id));
        if (
          !row ||
          !isShipped("irmaa_brackets", row, await shippedData(ctx.db))
        )
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Ledgr doesn't ship this figure.",
          });
        await ctx.db
          .update(schema.irmaaBrackets)
          .set({ origin: "seed", sourceVersion: 0, confirmedAt: null })
          .where(eq(schema.irmaaBrackets.id, input.id));
        await reconcileReferenceData(ctx.db);
      }),
  }),
};
