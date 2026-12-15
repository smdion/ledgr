/**
 * The growth model's procedures (config/growth-model.schema.ts): a profile's glide path pick,
 * growth choice and Custom rows. Profile writes need the scenario permission.
 */
import {
  profileGrowthModelInputSchema,
  saveCustomGlidePathInputSchema,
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
