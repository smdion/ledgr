import { eq, asc } from "drizzle-orm";
import { z } from "zod/v4";
import { protectedProcedure } from "../../trpc";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { profilesWithResolvedActive } from "@/lib/pure/budget/listed-profiles";
import { listBudgetItems } from "@/server/data/budget-rows";
import { getActiveBudgetColumn } from "@/server/data/column-settings";
import { getResolvedGoalAllocations } from "@/server/services/savings/savings-allocation";
import { resolveLinkedBudgetItemAmounts } from "@/server/services/budget/linked-items";
import {
  resolveProfileSelection,
  summaryProfileIdsInput,
} from "@/server/services/profile-selection";
import { computePaycheckSummary } from "@/server/services/paycheck/summary";
import {
  computeBudgetActiveSummary,
  zBudgetActiveSummaryInput,
} from "@/server/services/budget/active-summary";
import { netMonthlyTakeHome } from "@/lib/pure/paycheck/monthly-take-home";
import {
  budgetColumnSum,
  clampBudgetColumn,
  monthWeights,
} from "@/lib/pure/budget/item-amount";
import { computeBudgetAnnualTotal } from "@/lib/pure/budget/annual-total";

/** Every budget profile's name, active mark, columns and month weights, in id order: one read. */
async function listedProfiles(db: DbOrTx) {
  const rows = await db
    .select({
      id: schema.budgetProfiles.id,
      name: schema.budgetProfiles.name,
      isActive: schema.budgetProfiles.isActive,
      columnLabels: schema.budgetProfiles.columnLabels,
      columnMonths: schema.budgetProfiles.columnMonths,
    })
    .from(schema.budgetProfiles)
    .orderBy(asc(schema.budgetProfiles.id));
  return profilesWithResolvedActive(
    rows.map((p) => ({ ...p, columnMonths: monthWeights(p.columnMonths) })),
  );
}

export const summaryProcedures = {
  /** Every budget profile without its totals: what the shell and the profile pickers show. */
  listProfileChoices: protectedProcedure.query(({ ctx }) =>
    listedProfiles(ctx.db),
  ),

  /**
   * Every budget profile with summary totals and its own "Unspent": take-home pay under the
   * active Contribution/Salary Profiles, minus that profile's spending and savings
   * allocations, all at `selectedColumn` (default: the saved active budget column).
   */
  computeProfileTotals: protectedProcedure
    .input(
      z
        .object({ selectedColumn: z.number().int().min(0).optional() })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const profiles = await listedProfiles(ctx.db);
      const pickedColumn =
        input?.selectedColumn ?? (await getActiveBudgetColumn(ctx.db));

      // Intentional batch load: fetch all items once and distribute across profiles
      // in memory. This is O(1) queries regardless of profile count, not N+1.
      const [allItems, activeGoals, activeProfiles] = await Promise.all([
        listBudgetItems(ctx.db),
        ctx.db
          .select()
          .from(schema.savingsGoals)
          .where(eq(schema.savingsGoals.isActive, true)),
        resolveProfileSelection(ctx.scope),
      ]);
      // Savings funding is per (goal, profile): resolve per profile and fold the
      // monthly total into annualTotal, which covers budget items and savings.
      const monthlySavingsByProfile = new Map<number, number>();
      if (activeGoals.length > 0) {
        await Promise.all(
          profiles.map(async (p) => {
            const resolved = await getResolvedGoalAllocations(
              ctx.db,
              activeGoals,
              p.id,
            );
            let total = 0;
            for (const r of resolved.values()) total += r.monthlyContribution;
            monthlySavingsByProfile.set(p.id, total);
          }),
        );
      }

      // ── Take-home pay ──
      // One active Contribution/Salary pair for every budget profile (a column is
      // a spending level, not a pay world), via the Paycheck page's computePaycheckSummary.
      const paycheckData = await computePaycheckSummary(
        ctx,
        summaryProfileIdsInput(activeProfiles),
      );
      const netMonthly = netMonthlyTakeHome(paycheckData);

      const rows: Array<
        (typeof profiles)[number] & {
          annualTotal: number;
          columnCount: number;
          monthlyTotal: number;
          weightedMonthlySpending: number;
          monthlySavings: number;
          netMonthly: number | null;
          unspentMonthly: number | null;
        }
      > = [];

      for (const p of profiles) {
        const items = allItems.filter((i) => i.profileId === p.id);
        const numColumns = p.columnLabels.length;
        const column = clampBudgetColumn(p, pickedColumn);
        // Resolved through the same chain computeActiveSummary uses (see
        // resolveLinkedBudgetItemAmounts): raw `amounts` is stale for a
        // contribution-linked item.
        const resolvedItems = await resolveLinkedBudgetItemAmounts(
          ctx,
          items,
          numColumns,
          activeProfiles,
        );
        const monthlySavings = monthlySavingsByProfile.get(p.id) ?? 0;
        // The Budget page's annual total (weighted, else the column × 12), plus
        // savings (savings funding doesn't vary by mode — see
        // savings_goal_profile_allocations' table comment).
        const budgetAnnual = computeBudgetAnnualTotal(resolvedItems, column, p);
        const annualTotal = budgetAnnual + monthlySavings * 12;
        const spending = budgetAnnual / 12;

        rows.push({
          ...p,
          annualTotal,
          columnCount: numColumns,
          // The column's raw monthly spending — meaningful on its own only for
          // non-weighted profiles (a single mode IS the year). For weighted
          // profiles, use weightedMonthlySpending instead.
          monthlyTotal: budgetColumnSum(resolvedItems, column, numColumns),
          // Weighted spending, blended to a "typical month" (budgetAnnual/12)
          // — what a weighted profile's own monthlyTotal can't say.
          weightedMonthlySpending: spending,
          monthlySavings,
          /** Take-home pay under the active profiles. Null when nobody has
           *  an active job/paycheck to compute from. */
          netMonthly,
          /** netMonthly − this profile's spending − its savings allocations.
           *  Null whenever netMonthly is. */
          unspentMonthly:
            netMonthly === null ? null : netMonthly - spending - monthlySavings,
        });
      }

      return rows;
    }),

  /** Returns the active budget profile's calculator result for a given column. */
  computeActiveSummary: protectedProcedure
    .input(zBudgetActiveSummaryInput)
    .query(({ ctx, input }) => computeBudgetActiveSummary(ctx, input)),
};
