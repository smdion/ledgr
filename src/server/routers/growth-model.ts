/**
 * The growth model's procedures (config/growth-model.schema.ts): a profile's glide path pick,
 * growth choice and Custom rows; the three system glide paths; the fixed-rate table. Profile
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
  setGrowthInputSchema,
} from "@/lib/config/growth-model.schema";
import {
  getProfileGrowthModel,
  saveCustomGlidePath,
  setProfileGlidePath,
  setProfileGrowth,
} from "@/server/services/simulation/growth-model-edit";
import {
  getGrowthRates,
  listSystemGlidePaths,
  resetGrowthRates,
  resetSystemGlidePath,
  saveGrowthRates,
  saveSystemGlidePath,
} from "@/server/services/simulation/system-growth-edit";
import {
  adminProcedure,
  createTRPCRouter,
  protectedProcedure,
  scenarioProcedure,
} from "../trpc";

export const growthModelRouter = createTRPCRouter({
  /** A profile's glide path pick, mix in effect, Custom rows, growth choice and rates. */
  get: protectedProcedure
    .input(profileGrowthModelInputSchema)
    .query(({ ctx, input }) =>
      getProfileGrowthModel(ctx, input.retirementProfileId),
    ),
  /** Picks a system glide path or Custom; refused when the pick can't run today. */
  setGlidePath: scenarioProcedure
    .input(setGlidePathInputSchema)
    .mutation(({ ctx, input }) => setProfileGlidePath(ctx, input)),
  /** Sets what the profile grows at; returns the model as read after. */
  setGrowth: scenarioProcedure
    .input(setGrowthInputSchema)
    .mutation(({ ctx, input }) => setProfileGrowth(ctx, input)),
  /** Replaces the profile's Custom rows and picks Custom; a stale revision is a CONFLICT. */
  saveCustomGlidePath: scenarioProcedure
    .input(saveCustomGlidePathInputSchema)
    .mutation(({ ctx, input }) => saveCustomGlidePath(ctx, input)),
});

export const systemGlidePathsRouter = createTRPCRouter({
  /** Aggressive, Moderate and Conservative, each with its shipped rows and the profiles on it. */
  list: protectedProcedure.query(({ ctx }) => listSystemGlidePaths(ctx.db)),
  /** Saves a system glide path for every profile on it; a stale revision is a CONFLICT. */
  save: adminProcedure
    .input(saveSystemGlidePathInputSchema)
    .mutation(({ ctx, input }) => saveSystemGlidePath(ctx.db, input)),
  /** Restores a system glide path's shipped rows; refused while a shipped class is gone. */
  reset: adminProcedure
    .input(resetSystemGlidePathInputSchema)
    .mutation(({ ctx, input }) => resetSystemGlidePath(ctx.db, input)),
});

export const growthRatesRouter = createTRPCRouter({
  /** The fixed-rate table, its shipped rows and their source, and the profiles on it. */
  get: protectedProcedure.query(({ ctx }) => getGrowthRates(ctx.db)),
  /** Replaces the table for every profile on Fixed rates; a stale revision is a CONFLICT. */
  save: adminProcedure
    .input(saveGrowthRatesInputSchema)
    .mutation(({ ctx, input }) => saveGrowthRates(ctx.db, input)),
  /** Replaces the whole table with the shipped rates. */
  reset: adminProcedure
    .input(resetGrowthRatesInputSchema)
    .mutation(({ ctx, input }) => resetGrowthRates(ctx.db, input)),
});
