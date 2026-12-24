/**
 * The growth model's procedures (config/growth-model.schema.ts): a profile's glide path pick
 * and Custom rows; the three system glide paths; the fixed-rate table. Profile
 * writes need the scenario permission; the household-wide ones are admin's.
 */
import {
  profileGrowthModelInputSchema,
  resetGrowthRatesInputSchema,
  resetSystemGlidePathInputSchema,
  saveCustomGlidePathInputSchema,
  saveGrowthRatesInputSchema,
  saveSystemGlidePathInputSchema,
  setGlidePathInputSchema,
  setReturnSourceInputSchema,
  setSimulationCentreInputSchema,
} from "@/lib/config/growth-model.schema";
import {
  getProfileGrowthModel,
  saveCustomGlidePath,
  setProfileGlidePath,
  setProfileReturnSource,
} from "@/server/services/simulation/growth-model-edit";
import {
  getGrowthRates,
  listSystemGlidePaths,
  resetGrowthRates,
  resetSystemGlidePath,
  saveGrowthRates,
  saveSystemGlidePath,
  setSimulationCentre,
} from "@/server/services/simulation/system-growth-edit";
import {
  adminProcedure,
  createTRPCRouter,
  protectedProcedure,
  scenarioProcedure,
} from "../trpc";

export const growthModelRouter = createTRPCRouter({
  /** A profile's glide path pick, mix in effect, Custom rows, stock share and rates. */
  get: protectedProcedure
    .input(profileGrowthModelInputSchema)
    .query(({ ctx, input }) =>
      getProfileGrowthModel(ctx, input.retirementProfileId),
    ),
  /** Picks a system glide path or Custom; refused when the pick can't run today. */
  setGlidePath: scenarioProcedure
    .input(setGlidePathInputSchema)
    .mutation(({ ctx, input }) => setProfileGlidePath(ctx, input)),
  /** Picks where the profile's Simulation takes its returns: market history or Vanguard's
   *  forecast. */
  setReturnSource: scenarioProcedure
    .input(setReturnSourceInputSchema)
    .mutation(({ ctx, input }) => setProfileReturnSource(ctx, input)),
  /** Replaces the profile's Custom rows and picks Custom; a stale revision is a CONFLICT. */
  saveCustomGlidePath: scenarioProcedure
    .input(saveCustomGlidePathInputSchema)
    .mutation(({ ctx, input }) => saveCustomGlidePath(ctx, input)),
});

export const systemGlidePathsRouter = createTRPCRouter({
  /** More stocks, Balanced and Fewer stocks, each with its published source and the profiles on
   *  it. */
  list: protectedProcedure.query(({ ctx }) => listSystemGlidePaths(ctx)),
  /** Saves a system glide path for every profile on it; a stale revision is a CONFLICT. */
  save: adminProcedure
    .input(saveSystemGlidePathInputSchema)
    .mutation(({ ctx, input }) => saveSystemGlidePath(ctx, input)),
  /** Goes back to a system glide path's published mix; refused while a class it needs is gone. */
  reset: adminProcedure
    .input(resetSystemGlidePathInputSchema)
    .mutation(({ ctx, input }) => resetSystemGlidePath(ctx, input)),
});

export const growthRatesRouter = createTRPCRouter({
  /** The fixed rates: the typed table, or the shipped rule with the active profile's line; the
   *  rule's source, the profiles, and whether the Simulation centres on them. */
  get: protectedProcedure.query(({ ctx }) => getGrowthRates(ctx.db, ctx.scope)),
  /** Replaces the table every Fixed-return plan grows at; a stale revision is a CONFLICT. */
  save: adminProcedure
    .input(saveGrowthRatesInputSchema)
    .mutation(({ ctx, input }) => saveGrowthRates(ctx.db, ctx.scope, input)),
  /** Turns on or off the centring of every Simulation on the table. */
  setSimulationCentre: adminProcedure
    .input(setSimulationCentreInputSchema)
    .mutation(({ ctx, input }) =>
      setSimulationCentre(ctx.db, ctx.scope, input.on),
    ),
  /** Empties the table: every Fixed-return plan grows at the shipped rule. */
  reset: adminProcedure
    .input(resetGrowthRatesInputSchema)
    .mutation(({ ctx, input }) => resetGrowthRates(ctx.db, ctx.scope, input)),
});
