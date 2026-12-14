/** The fixed-return engine run for one plan input (the `computeProjection` query), read from
 *  the projection cache when it holds that input, with the plan's metadata. */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import {
  decumulationDefaultsInputSchema,
  decumulationOverrideArraySchema,
} from "@/lib/pure/engine/types";
import { buildCoastFireProfileSwitches } from "@/lib/pure/retirement/coast-fire";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";
import { projectionResultFor } from "@/server/services/projection/projection-result";
import {
  accumulationOverrideArraySchema,
  brokerageWithdrawalsSchema,
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { projectionMetadata } from "@/server/services/projection/projection-metadata";

export const computeProjectionInputSchema = z.strictObject({
  // Accumulation defaults are derived from paycheck/contribution accounts on the server.
  // No client-side accumulation defaults input.

  // --- Decumulation defaults ---
  decumulationDefaults: decumulationDefaultsInputSchema,

  // --- Accumulation overrides ---
  accumulationOverrides: accumulationOverrideArraySchema.optional(),

  // --- Decumulation overrides ---
  decumulationOverrides: decumulationOverrideArraySchema.optional(),
  brokerageWithdrawals: brokerageWithdrawalsSchema,

  selection: profileSelectionSchema.optional(),
  /** Optional snapshot ID — use a historical portfolio snapshot instead of the latest. */
  snapshotId: zId.optional(),
  /** Coast FIRE override: zero all contributions from this age, replacing user
   *  accumulation overrides for this query (decumulation overrides are kept). */
  coastFireOverrideAge: z.number().int().min(18).max(120).optional(),
  /** Bypass the projection cache and force a fresh compute — the
   *  explicit "Run Simulation" action, not the default query path. */
  forceRefresh: z.boolean().optional(),
});

type Payload = NonNullable<
  Awaited<ReturnType<typeof prepareProjectionRun>>["payload"]
>;

/** The warnings the Retirement page shows for a fixed-return run: what the payload's silent
 *  fallbacks did, then the engine's, then a missing contribution account. The query and the
 *  plan readings both read them here. */
export function projectionWarnings(
  {
    activeContribs,
    noContribData,
    portfolioTotal,
  }: Pick<Payload, "activeContribs" | "noContribData" | "portfolioTotal">,
  engineWarnings: readonly string[],
): string[] {
  const unset = activeContribs.filter(
    (c) => c.contributionValue === null || c.contributionValue === undefined, // from a cast stored entry: null is reachable
  ).length;
  return [
    ...(unset > 0
      ? [
          `${unset} contribution account(s) have no contribution value set — defaulting to $0`,
        ]
      : []),
    ...(portfolioTotal === 0
      ? [
          "No portfolio snapshot available — all starting balances default to $0",
        ]
      : []),
    ...engineWarnings,
    ...(noContribData
      ? [
          "No contribution accounts found — projections may be inaccurate. Add contribution accounts on the Paycheck page.",
        ]
      : []),
  ];
}

export async function computeProjection({
  ctx,
  input,
}: {
  ctx: Parameters<typeof prepareProjectionRun>[0];
  input: z.output<typeof computeProjectionInputSchema>;
}) {
  const { data, payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  if (!payload) return { result: null };
  // No return rate: a state, not an engine throw.
  if (payload.notConfigured)
    return { result: null, notConfigured: payload.notConfigured };

  const { baseEngineInput } = payload;

  // With coastFireOverrideAge, add a ProfileSwitch zeroing contributions + match from
  // the coast year, merged with the user's pre-coast switches (buildCoastFireProfileSwitches).
  const profileSwitchesForEngine =
    input.coastFireOverrideAge != null
      ? buildCoastFireProfileSwitches(
          baseEngineInput,
          input.coastFireOverrideAge,
        )
      : baseEngineInput.profileSwitches;

  const engineInput = {
    ...(await prepareEngineInput(ctx.db, payload, input)),
    profileSwitches: profileSwitchesForEngine,
  };
  const ran = await projectionResultFor(
    ctx.db,
    engineInput,
    input.forceRefresh,
  );
  const result = {
    ...ran,
    warnings: projectionWarnings(payload, ran.warnings),
  };

  return { result, ...projectionMetadata(data, payload) };
}
