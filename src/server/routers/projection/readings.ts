/**
 * Readings: each headline built once on the server, for every surface to word (RULES § How Ledgr
 * calculates 1). Under `projection` so every save that invalidates projections refreshes them.
 */
import { z } from "zod/v4";
import { zInt4, zYear } from "@/lib/utils/zod-fields";
import {
  createTRPCRouter,
  portfolioProcedure,
  protectedProcedure,
} from "../../trpc";
import { assetMixReading } from "@/server/services/readings/asset-mix";
import { budgetReading } from "@/server/services/readings/budget";
import { coastFireReading } from "@/server/services/readings/coast-fire";
import { netWorthHistoryReading } from "@/server/services/readings/net-worth";
import { emergencyFundReading } from "@/server/services/readings/emergency-fund";
import {
  MERCHANT_SEARCH_MAX,
  merchantSearchable,
} from "@/lib/pure/budget/merchant-spend";
import { merchantSpendingReading } from "@/server/services/readings/merchant-spending";
import { COMPARISON_PERIODS } from "@/lib/config/display-labels/expenses-comparison";
import { expensesComparisonReading } from "@/server/services/readings/expenses-comparison";
import { nestEggReading } from "@/server/services/readings/nest-egg";
import { paycheckReading } from "@/server/services/readings/paycheck";
import { PERF_CATEGORY_DISPLAY_ORDER } from "@/lib/config/display-labels";
import { performanceReading } from "@/server/services/readings/performance";
import { portfolioReading } from "@/server/services/readings/portfolio";
import { taxBucketsReading } from "@/server/services/readings/tax-buckets";
import { taxBucketsAtRetirementReading } from "@/server/services/readings/tax-buckets-at-retirement";
import { stressTestReading } from "@/server/services/readings/stress-test";
import { projectionHealthReading } from "@/server/services/readings/projection-health";
import { strategyComparisonReading } from "@/server/services/readings/strategy-comparison";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";
import { planSettingsReading } from "@/server/services/readings/plan-settings";
import { planVerdictReading } from "@/server/services/readings/plan-verdict";
import {
  savingsRateReading,
  zSavingsRateInput,
} from "@/server/services/readings/savings-rate";
import { withdrawalReading } from "@/server/services/readings/withdrawal";
import { yearReading } from "@/server/services/readings/year";
import { yearCompareReading } from "@/server/services/readings/year-compare";
import { yearCompareSpendingReading } from "@/server/services/readings/year-compare/spending";
import { planChangeReading } from "@/server/services/readings/plan-change";
import { WHAT_IF_LEVERS } from "@/lib/config/what-if-levers";
import { coastFireInputSchema } from "./coast-fire";
import { simulationInputSchema } from "./monte-carlo";

/** The Simulation query's input, less what a peek decides for itself. */
const planInputSchema = simulationInputSchema.omit({
  peekOnly: true,
  forceRefresh: true,
  runId: true,
});

/** The two years a comparison reads, in either order. */
const zTwoYears = z
  .object({ yearA: zYear, yearB: zYear })
  .refine(({ yearA, yearB }) => yearA !== yearB, {
    message: "Pick two different years.",
  });

const { retireYears, retirementSpending, extraSaving } = WHAT_IF_LEVERS;

export const readingsRouter = createTRPCRouter({
  /** The saved plan beside it with one or more changes, both at fixed returns; saves nothing and
   *  starts no Simulation. */
  computePlanChange: protectedProcedure
    .input(
      z.strictObject({
        retireYears: z.int().min(retireYears.min).max(retireYears.max),
        retirementSpending: z
          .number()
          .min(retirementSpending.min)
          .max(retirementSpending.max),
        extraSaving: z.number().min(extraSaving.min).max(extraSaving.max),
      }),
    )
    .query(({ ctx, input }) => planChangeReading(ctx, input)),
  readings: createTRPCRouter({
    /** The Coast FIRE reading; reads a cached Simulation run, never starts one. With no input,
     *  the server builds the saved plan's. */
    getCoastFire: protectedProcedure
      .input(coastFireInputSchema.optional())
      .query(({ ctx, input }) => coastFireReading(ctx, input)),
    /** The plan verdict reading: the Projection and the cached Simulation run against the one
     *  bar; never starts a run. With no input, the server builds the saved plan's. */
    getPlanVerdict: protectedProcedure
      .input(planInputSchema.optional())
      .query(({ ctx, input }) => planVerdictReading(ctx, input)),
    /** The nest egg at retirement and the end balance, as the hero and the Dashboard show them;
     *  never starts a run. With no input, the server builds the saved plan's. */
    getNestEgg: protectedProcedure
      .input(planInputSchema.optional())
      .query(({ ctx, input }) => nestEggReading(ctx, input)),
    /** The settings the fixed-return plan and the Simulation run on; never starts a run. With
     *  no input, the server builds the saved plan's. */
    getPlanSettings: protectedProcedure
      .input(planInputSchema.optional())
      .query(({ ctx, input }) => planSettingsReading(ctx, input)),
    /** One year as the Retirement page's chart reads it, in today's and nominal dollars; never
     *  starts a run. With no plan, the server builds the saved plan's. */
    getYear: protectedProcedure
      .input(z.object({ year: zInt4, plan: planInputSchema.optional() }))
      .query(({ ctx, input }) => yearReading(ctx, input)),
    /** Spending at one merchant: the synced years, and older years fetched from the budget app
     *  from `fromYear` for this search alone, never stored. */
    getMerchantSpending: protectedProcedure
      .input(
        z.object({
          search: z
            .string()
            .max(MERCHANT_SEARCH_MAX)
            .refine(merchantSearchable, {
              message: "Search for at least two letters or digits.",
            }),
          fromYear: z.int().min(1900).max(9999).optional(),
        }),
      )
      .query(({ ctx, input }) => merchantSpendingReading(ctx, input)),
    /** Spending per budget category this month, quarter or year to date (default: the
     *  month) and in the same months a year before, from the synced transactions. */
    getExpensesComparison: protectedProcedure
      .input(
        z.object({ period: z.enum(COMPARISON_PERIODS).optional() }).optional(),
      )
      .query(({ ctx, input }) => expensesComparisonReading(ctx, input)),
    /** The withdrawal reading for the saved plan: year 1's withdrawal and the cached
     *  Simulation's median of it; never starts a run. */
    getWithdrawal: protectedProcedure.query(({ ctx }) =>
      withdrawalReading(ctx),
    ),
    /** The asset mix against the target, as Benchmarks shows it, with the rebalance check.
     *  No page reads it: investment saves don't invalidate it. */
    getAssetMix: portfolioProcedure.query(({ ctx }) =>
      assetMixReading(ctx.db, ctx.scope.asOf, ctx.scope),
    ),
    /** The savings rate reading, with and without the employer match. With no input, the
     *  saved switches over the active profiles' projected year. */
    getSavingsRate: protectedProcedure
      .input(zSavingsRateInput)
      .query(({ ctx, input }) => savingsRateReading(ctx, input)),
    /** Each person's paycheck and the household's tax under the active profiles, with each
     *  person's contributions per account, through payroll and outside it. */
    getPaycheck: protectedProcedure.query(({ ctx }) => paycheckReading(ctx)),
    /** Money to reach in an emergency: the emergency fund and its months, the savings goals,
     *  cash, and Retirement and Portfolio money apart. No page reads it yet. */
    getEmergencyFund: protectedProcedure.query(({ ctx }) =>
      emergencyFundReading(ctx),
    ),
    /** Net worth at each year end with its changes, as the Trends page's Year-over-Year
     *  History shows them; `year` picks the year sent in full (default: the latest). */
    getNetWorthHistory: protectedProcedure
      .input(z.object({ year: zInt4.optional() }).optional())
      .query(({ ctx, input }) => netWorthHistoryReading(ctx, input)),
    /** Two of Historical's years side by side, as Compare Years shows and prints them. With no
     *  input, the latest closed year against the closed one before it. */
    getYearCompare: protectedProcedure
      .input(zTwoYears.optional())
      .query(({ ctx, input }) => yearCompareReading(ctx, input)),
    /** Compare Years' spending and budget; a year not synced and the months' budgets are read from
     *  the budget app, never stored. */
    getYearCompareSpending: protectedProcedure
      .input(zTwoYears)
      .query(({ ctx, input }) => yearCompareSpendingReading(ctx, input)),
    /** Today's budget: the active Budget profile at the Budget page's saved column. */
    getBudget: protectedProcedure.query(({ ctx }) => budgetReading(ctx)),
    /** Each year's return and flows for one Performance category (default: all accounts), and
     *  the lifetime totals, from the Performance page's own summary. */
    getPerformance: protectedProcedure
      .input(
        z
          .object({ category: z.enum(PERF_CATEGORY_DISPLAY_ORDER).optional() })
          .optional(),
      )
      .query(({ ctx, input }) => performanceReading(ctx, input)),
    /** The latest portfolio snapshot's balances, grouped as the Portfolio page's Account
     *  Balances card groups them (portfolioBreakdowns). */
    getPortfolio: protectedProcedure.query(({ ctx }) => portfolioReading(ctx)),
    /** Tax Buckets' "Now" totals and buckets, from the latest snapshot. */
    getTaxBuckets: protectedProcedure.query(({ ctx }) =>
      taxBucketsReading(ctx),
    ),
    /** Tax Buckets' "At Retirement" totals and buckets, as the page shows them; with no
     *  selection, the active profiles'. */
    getTaxBucketsAtRetirement: protectedProcedure
      .input(
        z
          .strictObject({ selection: profileSelectionSchema.optional() })
          .optional(),
      )
      .query(({ ctx, input }) =>
        taxBucketsAtRetirementReading(ctx, input?.selection),
      ),
    /** Projection Health's stress test rows, from the page's own query; with no selection,
     *  the active profiles'. */
    getStressTest: protectedProcedure
      .input(
        z
          .strictObject({ selection: profileSelectionSchema.optional() })
          .optional(),
      )
      .query(({ ctx, input }) => stressTestReading(ctx, input?.selection)),
    /** Projection Health's callouts, as the page's projection response carries them; with no
     *  selection, the active profiles'. */
    getProjectionHealth: protectedProcedure
      .input(
        z
          .strictObject({ selection: profileSelectionSchema.optional() })
          .optional(),
      )
      .query(({ ctx, input }) =>
        projectionHealthReading(ctx, input?.selection),
      ),
    /** The Withdrawal Strategy Comparison table, from the comparison the page last ran (the
     *  cache only; never a run); with no selection, the active profiles'. */
    getStrategyComparison: protectedProcedure
      .input(
        z
          .strictObject({ selection: profileSelectionSchema.optional() })
          .optional(),
      )
      .query(({ ctx, input }) =>
        strategyComparisonReading(ctx, input?.selection),
      ),
  }),
});
