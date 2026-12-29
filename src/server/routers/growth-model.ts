/**
 * The growth model's procedures (config/growth-model.schema.ts): a profile's growth choice and
 * Custom rows, the household's typed rates, and the three system glide paths. Profile writes need the scenario permission; the
 * household-wide ones are admin's.
 */
import {
  profileGrowthModelInputSchema,
  resetSystemGlidePathInputSchema,
  saveCustomGlidePathInputSchema,
  saveSystemGlidePathInputSchema,
  saveTypedRatesInputSchema,
  setGrowthChoiceInputSchema,
  setReturnSourceInputSchema,
} from "@/lib/config/growth-model.schema";
import {
  getProfileGrowthModel,
  listUnansweredGrowth,
  saveCustomGlidePath,
  saveTypedRates,
  setProfileGrowthChoice,
  setProfileReturnSource,
} from "@/server/services/simulation/growth-model-edit";
import {
  listSystemGlidePaths,
  resetSystemGlidePath,
  saveSystemGlidePath,
} from "@/server/services/simulation/system-growth-edit";
import {
  adminProcedure,
  createTRPCRouter,
  protectedProcedure,
  scenarioProcedure,
} from "../trpc";

export const growthModelRouter = createTRPCRouter({
  /** A profile's growth choice, mix in effect, Custom rows, stock share and rates. */
  get: protectedProcedure
    .input(profileGrowthModelInputSchema)
    .query(({ ctx, input }) =>
      getProfileGrowthModel(ctx, input.retirementProfileId),
    ),
  /** The profiles whose growth choice isn't made, with what each ran on until now. */
  listUnanswered: protectedProcedure.query(({ ctx }) =>
    listUnansweredGrowth(ctx),
  ),
  /** Makes a profile's growth choice; refused when it can't run today. */
  setGrowthChoice: scenarioProcedure
    .input(setGrowthChoiceInputSchema)
    .mutation(({ ctx, input }) => setProfileGrowthChoice(ctx, input)),
  /** Picks where the profile's mix takes its returns: market history or Vanguard's forecast. */
  setReturnSource: scenarioProcedure
    .input(setReturnSourceInputSchema)
    .mutation(({ ctx, input }) => setProfileReturnSource(ctx, input)),
  /** Replaces the profile's Custom rows and chooses Custom; a stale revision is a CONFLICT. */
  saveCustomGlidePath: scenarioProcedure
    .input(saveCustomGlidePathInputSchema)
    .mutation(({ ctx, input }) => saveCustomGlidePath(ctx, input)),
  /** Replaces the household's typed growth rates and chooses them for the profile; every profile on
   *  them changes, so it is an admin's. A stale revision is a CONFLICT. */
  saveTypedRates: adminProcedure
    .input(saveTypedRatesInputSchema)
    .mutation(({ ctx, input }) => saveTypedRates(ctx, input)),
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
