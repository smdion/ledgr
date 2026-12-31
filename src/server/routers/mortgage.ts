/** Mortgage router for amortization calculations, extra payment tracking, and loan/what-if/extra-payment CRUD across multiple loans. */
import { z } from "zod/v4";
import { asc, eq } from "drizzle-orm";
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../trpc";
import * as schema from "@/lib/db/schema";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import {
  updateInputOf,
  zCalendarDate,
  zDecimal,
  zId,
  zInt4,
} from "@/lib/utils/zod-fields";
import { dropMappingsTo } from "@/server/data/delete-references";
import { zHome } from "@/lib/pure/net-worth/home.schema";
import { getHome, saveHome } from "@/server/data/homes";
import { getMortgageLoans } from "@/server/data/mortgages";
import { writtenRow } from "@/server/data/written-row";
import { firstRow } from "@/lib/utils/first-row";
import { computeMortgageActiveSummary } from "@/server/services/debts/mortgage-active-summary";

// --- CRUD Zod schemas ---

const mortgageLoanInput = z.object({
  name: z.string().min(1),
  isActive: z.boolean().default(false),
  refinancedFromId: zId.nullable().optional(),
  paidOffDate: zCalendarDate.nullable().optional(),
  principalAndInterest: zDecimal,
  pmi: zDecimal.default("0"),
  insuranceAndTaxes: zDecimal.default("0"),
  totalEscrow: zDecimal.default("0"),
  interestRate: zDecimal,
  termYears: zInt4.min(1).max(50),
  originalLoanAmount: zDecimal,
  firstPaymentDate: zCalendarDate,
});

const mortgageWhatIfInput = z.object({
  loanId: zId.nullable().optional(),
  label: z.string().min(1),
  extraMonthlyPrincipal: zDecimal,
  extraOneTimePayment: zDecimal.default("0"),
  sortOrder: zInt4.default(0),
});

const mortgageExtraPaymentInput = z.object({
  loanId: zId,
  paymentDate: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  amount: zDecimal,
  notes: z.string().nullable().optional(),
});

const loanBounds = fitsColumnsOf(schema.mortgageLoans);
const whatIfBounds = fitsColumnsOf(schema.mortgageWhatIfScenarios);
const extraPaymentBounds = fitsColumnsOf(schema.mortgageExtraPayments);

export const mortgageRouter = createTRPCRouter({
  /**
   * Every loan's amortization with its extra payments, each what-if's outcome, and the active
   * loan's result.
   */
  computeActiveSummary: protectedProcedure.query(({ ctx }) =>
    computeMortgageActiveSummary(ctx),
  ),

  mortgageLoans: createTRPCRouter({
    /** Every mortgage loan, by id. */
    list: protectedProcedure.query(({ ctx }) => getMortgageLoans(ctx.db)),
    /** Add a loan. The form sends `home` when none is entered yet: both save together, so the
     *  debt never counts without the home. A home entered since is kept. */
    create: adminProcedure
      .input(
        mortgageLoanInput
          .extend({ home: zHome.optional() })
          .superRefine(loanBounds),
      )
      .mutation(({ ctx, input: { home, ...loan } }) =>
        ctx.db.transaction(async (tx) => {
          if (home && !(await getHome(tx))) await saveHome(tx, home);
          return tx
            .insert(schema.mortgageLoans)
            .values(loan)
            .returning()
            .then(firstRow);
        }),
      ),
    update: adminProcedure
      .input(updateInputOf(mortgageLoanInput).superRefine(loanBounds))
      .mutation(({ ctx, input: { id, ...data } }) =>
        ctx.db
          .update(schema.mortgageLoans)
          .set(data)
          .where(eq(schema.mortgageLoans.id, id))
          .returning()
          .then(writtenRow("Loan")),
      ),
    /** Delete a loan and the budget-API mappings that point at it. */
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        ctx.db.transaction(async (tx) => {
          await dropMappingsTo(tx, { loanId: input.id });
          await tx
            .delete(schema.mortgageLoans)
            .where(eq(schema.mortgageLoans.id, input.id));
        }),
      ),
  }),

  mortgageWhatIfScenarios: createTRPCRouter({
    /**
     * Every mortgage what-if (extra principal or a one-time payment), in sort order.
     */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.mortgageWhatIfScenarios)
        .orderBy(asc(schema.mortgageWhatIfScenarios.sortOrder)),
    ),
    create: adminProcedure
      .input(mortgageWhatIfInput.superRefine(whatIfBounds))
      .mutation(({ ctx, input }) =>
        ctx.db
          .insert(schema.mortgageWhatIfScenarios)
          .values(input)
          .returning()
          .then(firstRow),
      ),
    update: adminProcedure
      .input(updateInputOf(mortgageWhatIfInput).superRefine(whatIfBounds))
      .mutation(({ ctx, input: { id, ...data } }) =>
        ctx.db
          .update(schema.mortgageWhatIfScenarios)
          .set(data)
          .where(eq(schema.mortgageWhatIfScenarios.id, id))
          .returning()
          .then(writtenRow("What-if")),
      ),
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        ctx.db
          .delete(schema.mortgageWhatIfScenarios)
          .where(eq(schema.mortgageWhatIfScenarios.id, input.id)),
      ),
  }),

  mortgageExtraPayments: createTRPCRouter({
    /** Every extra mortgage payment, planned or made, by payment date. */
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db
        .select()
        .from(schema.mortgageExtraPayments)
        .orderBy(asc(schema.mortgageExtraPayments.paymentDate)),
    ),
    create: adminProcedure
      .input(mortgageExtraPaymentInput.superRefine(extraPaymentBounds))
      .mutation(({ ctx, input }) =>
        ctx.db
          .insert(schema.mortgageExtraPayments)
          .values(input)
          .returning()
          .then(firstRow),
      ),
    update: adminProcedure
      .input(
        updateInputOf(mortgageExtraPaymentInput).superRefine(
          extraPaymentBounds,
        ),
      )
      .mutation(({ ctx, input: { id, ...data } }) =>
        ctx.db
          .update(schema.mortgageExtraPayments)
          .set(data)
          .where(eq(schema.mortgageExtraPayments.id, id))
          .returning()
          .then(writtenRow("Extra payment")),
      ),
    delete: adminProcedure
      .input(z.object({ id: zId }))
      .mutation(({ ctx, input }) =>
        ctx.db
          .delete(schema.mortgageExtraPayments)
          .where(eq(schema.mortgageExtraPayments.id, input.id)),
      ),
  }),
});
