/**
 * Social Security claiming-age sweep. `pia` comes from the caller (a what-if
 * axis); the birth year is the projection's own, found by `personId` in
 * `perPersonSettings` (an unknown id is a BAD_REQUEST).
 */
import { z } from "zod/v4";
import { zId, zMoneyNumber } from "@/lib/utils/zod-fields";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { sweepClaimingAges } from "@/lib/pure/retirement/social-security";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import {
  prepareEngineInput,
  prepareProjectionRun,
  setupNotes,
} from "@/server/services/projection/projection-run";
import {
  buildSocialSecurityEntries,
  type SsEntryOverride,
} from "@/lib/pure/retirement/social-security-entries";
import {
  accumulationOverrideSchema,
  decumulationOverrideSchema,
} from "./_shared";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

export const socialSecurityRouter = createTRPCRouter({
  /**
   * Claiming-age sweep for one person on the household's real projection (`sweepClaimingAges`).
   * The withdrawal settings are the saved ones; `selection` = the page's picks.
   */
  computeSocialSecurityClaimingSweep: protectedProcedure
    .input(
      z.strictObject({
        personId: z.number().int(),
        pia: zMoneyNumber.positive(),
        ages: z.array(z.number().int().min(62).max(70)).min(1).optional(),
        accumulationOverrides: accumulationOverrideSchema,
        decumulationOverrides: decumulationOverrideSchema,
        selection: profileSelectionSchema.optional(),
        snapshotId: zId.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { payload } = await prepareProjectionRun(ctx, {
        selection: input.selection,
        snapshotId: input.snapshotId,
      });
      if (!payload) return { result: null };
      if (payload.notConfigured)
        return { result: null, notConfigured: payload.notConfigured };

      const { perPersonSettings } = payload.household;
      const person = perPersonSettings.find(
        (p) => p.personId === input.personId,
      );
      if (!person) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `No person with id ${input.personId} in this household's active profile.`,
        });
      }

      const engineInput = await prepareEngineInput(ctx, payload, input);

      // Everyone's entries are rebuilt for each candidate: a spouse's top-up depends on this
      // person's claiming age.
      const buildCandidateInput = (claimingAge: number): ProjectionInput => {
        const overrides = new Map<number, SsEntryOverride>([
          [person.personId, { pia: input.pia, startAge: claimingAge }],
        ]);
        return {
          ...engineInput,
          socialSecurityEntries: buildSocialSecurityEntries(
            perPersonSettings,
            payload.plan.filingStatus,
            0,
            overrides,
          ),
        };
      };

      return {
        result: sweepClaimingAges({
          pia: input.pia,
          dateOfBirth: person.dateOfBirth,
          ages: input.ages,
          buildCandidateInput,
        }),
        // The input's setup notes (inputWarnings), each once: the same
        // notes the projection shows.
        notes: setupNotes([engineInput], []),
      };
    }),
});
