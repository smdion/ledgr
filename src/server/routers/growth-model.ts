/**
 * The growth model's procedures (config/growth-model.schema.ts): a profile's growth choice and
 * Custom rows, and the three system glide paths. Profile writes need the scenario permission; the
 * household-wide ones are admin's.
 */
import {
  profileGrowthModelInputSchema,
  resetSystemGlidePathInputSchema,
  saveCustomGlidePathInputSchema,
  saveSystemGlidePathInputSchema,
  setGrowthChoiceInputSchema,
  setReturnSourceInputSchema,
} from "@/lib/config/growth-model.schema";
import {
  getProfileGrowthModel,
  listUnansweredGrowth,
  saveCustomGlidePath,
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
    listUnansweredGrowth(ctx.db),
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
