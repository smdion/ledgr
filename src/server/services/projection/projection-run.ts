/** A projection run: its household data and engine payload, and the engine
 *  input built from them ("Changes by year" and decumulation defaults). */

import { z } from "zod/v4";
import {
  getDefaultDecumulationOrder,
  DEFAULT_WITHDRAWAL_SPLITS as CONFIG_WITHDRAWAL_SPLITS,
} from "@/lib/config/account-types";
import { WITHDRAWAL_ROUTING_MODES } from "@/lib/config/withdrawal-routing";
import { WITHDRAWAL_STRATEGY_VALUES } from "@/lib/config/withdrawal-strategies";
import {
  loadSavedOverrideRows,
  savedOverrides,
} from "@/server/services/projection/saved-override-rows";
import type {
  AccumulationOverride,
  DecumulationDefaults,
  DecumulationOverride,
} from "@/lib/pure/engine/types";
import {
  accumulationOverrideArraySchema,
  decumulationOverrideArraySchema,
  storedWithdrawalOrderSchema,
  storedWithdrawalSplitsSchema,
} from "@/lib/pure/engine/types";
import { buildStrategyParams } from "@/lib/pure/retirement/projection-settings";
import { engineProfileOptions } from "@/lib/pure/household/profile-selection";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import {
  payloadOptionsOf,
  type PlanChange,
} from "@/lib/pure/retirement/what-if";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import type { Db } from "@/lib/db";
import {
  readsOf,
  type Reads,
  type RequestScope,
} from "@/server/data/request-scope";
import { planProblems } from "@/server/services/stored-values/plan-problems";
import { refuseStoredProblems } from "@/server/services/stored-values/refusal";

type RunCtx = { db: Db; scope: RequestScope };
type RunRequest = {
  selection?: ProfileSelection;
  snapshotId?: number;
  whatIf?: PlanChange;
};

/**
 * The household's data and engine payload for a request's profile
 * selection and snapshot; it stops (`refuseStoredProblems`) on a saved value
 * Ledgr can't use. The payload is returned as built: each caller keeps its
 * own early returns.
 */
export const prepareProjectionRun = (ctx: RunCtx, request: RunRequest) =>
  sharedRun(ctx, request, true);

/** `prepareProjectionRun` without the stop on the Retirement Profile's own values: only for the
 *  screens where one is set again. */
export const settingsRun = (ctx: RunCtx, request: RunRequest) =>
  sharedRun(ctx, request, false);

/** The run, built once per request, day and options. */
function sharedRun({ db, scope }: RunCtx, request: RunRequest, stops: boolean) {
  const options = engineProfileOptions(request.selection);
  const key = [
    scope.today,
    request.snapshotId ?? null,
    options,
    stops,
    ...(request.whatIf ? [request.whatIf] : []),
  ];
  // The first call's asOf builds the shared run: the run reads only its day.
  // Callers share one result, so none changes it (a frozen memo proves it).
  const build = (reads?: Reads) =>
    buildProjectionRun(db, scope.asOf, options, { ...request, stops }, reads);
  if (db !== scope.db) return build();
  return scope.share(`projection-run:${JSON.stringify(key)}`, () =>
    build(scope),
  );
}

async function buildProjectionRun(
  db: Db,
  asOf: Date,
  options: ReturnType<typeof engineProfileOptions>,
  request: RunRequest & { stops: boolean },
  reads: Reads = readsOf(db),
) {
  // The profile ids go to the reads only; the payload reads them from `data`.
  const { contributionProfileId, salaryProfileId, ...profiles } = options;
  const data = await fetchRetirementData(
    db,
    { snapshotId: request.snapshotId, contributionProfileId, salaryProfileId },
    reads,
  );
  // Before the payload, so one stop names everything: a read inside it stops on its own part alone.
  if (request.stops)
    refuseStoredProblems(
      await planProblems(db, data, { ...profiles, asOf }, reads),
    );
  const payload = await buildEnginePayload(db, data, {
    ...profiles,
    ...payloadOptionsOf(request.whatIf),
    asOf,
    reads,
  });
  return { profiles, data, payload };
}

/** The Brokerage page's planned withdrawals (PlannedBrokerageWithdrawal),
 *  sent with its projection. */
export const brokerageWithdrawalsSchema = z
  .array(
    z.object({
      // Any saved event's id and label: the page's saves don't bound them.
      id: z.string(),
      year: z.number().int(),
      amount: z.number().positive(),
      label: z.string().optional(),
    }),
  )
  .optional();

/** The "Changes by year" every projection runs with (relocation and the
 *  strategy comparison too), as engine types: what the caller sent, else
 *  the saved sets of the plan's Retirement Profile (`savedOverrides`). */
export async function resolveProjectionOverrides(
  { scope }: { scope: RequestScope },
  { retirementProfileId }: { retirementProfileId: number | null },
  input: {
    accumulationOverrides?: z.infer<typeof accumulationOverrideArraySchema>;
    decumulationOverrides?: z.infer<typeof decumulationOverrideArraySchema>;
  },
): Promise<{
  accumulationOverrides: AccumulationOverride[];
  decumulationOverrides: DecumulationOverride[];
}> {
  const rows =
    input.accumulationOverrides && input.decumulationOverrides
      ? []
      : (await scope.load(loadSavedOverrideRows)).filter(
          (row) =>
            row.profileId !== null && row.profileId === retirementProfileId,
        );
  return {
    accumulationOverrides:
      input.accumulationOverrides ??
      savedOverrides(rows, "accumulation", accumulationOverrideArraySchema),
    decumulationOverrides:
      input.decumulationOverrides ??
      savedOverrides(rows, "decumulation", decumulationOverrideArraySchema),
  };
}

/** The saved settings a withdrawal is routed by, as their save takes them (built on call: the
 *  account types are read at call time). */
const savedRouting = () =>
  z.object({
    withdrawalStrategy: z.enum(WITHDRAWAL_STRATEGY_VALUES),
    withdrawalRoutingMode: z.enum(WITHDRAWAL_ROUTING_MODES),
    withdrawalOrder: storedWithdrawalOrderSchema.nullish(),
    withdrawalSplits: storedWithdrawalSplitsSchema.nullish(),
  });

type DecumulationSettings = Parameters<typeof buildStrategyParams>[0] & {
  withdrawalStrategy: string;
  withdrawalRoutingMode: string;
  withdrawalOrder?: string[] | null;
  withdrawalSplits?: Record<string, number> | null;
  rmdExcessHandling?: string | null;
};
/**
 * Decumulation defaults from the saved settings, for every run: the one place the routing is
 * resolved. A NULL order or splits is the config's; a value outside its list was stopped on
 * before (`prepareProjectionRun`).
 */
export function buildDecumulationDefaults(
  settings: DecumulationSettings & { fiRate: number }, // the profile's FI rate
  distributionTaxRates: DecumulationDefaults["distributionTaxRates"],
) {
  const saved = savedRouting().parse(settings);
  return {
    withdrawalRate: settings.fiRate,
    withdrawalRoutingMode: saved.withdrawalRoutingMode,
    withdrawalOrder: saved.withdrawalOrder ?? getDefaultDecumulationOrder(),
    withdrawalSplits: saved.withdrawalSplits ?? { ...CONFIG_WITHDRAWAL_SPLITS },
    // No household setting: Traditional before Roth in every account. A year's change can set it.
    withdrawalTaxPreference: {},
    distributionTaxRates,
    withdrawalStrategy: saved.withdrawalStrategy,
    strategyParams: buildStrategyParams(settings),
    rmdExcessHandling:
      settings.rmdExcessHandling === "spend" ? "spend" : "reinvest",
  } satisfies DecumulationDefaults;
}

/** The notes from building these runs' inputs, each once: what a response shows beside its
 *  figures. */
export const setupNotes = (
  ...bases: readonly { inputWarnings?: string[] }[]
): string[] => [...new Set(bases.flatMap((b) => b.inputWarnings ?? []))];

/**
 * The payload's base input with the resolved decumulation defaults and the
 * "Changes by year" (omitted = the profile's saved rows), in that order.
 */
export async function prepareEngineInput<Base extends object>(
  ctx: { scope: RequestScope },
  payload: {
    plan: {
      retirementProfileId: number | null;
      settings: DecumulationSettings;
      fiRate: number;
      distributionTaxRates: DecumulationDefaults["distributionTaxRates"];
    };
    baseEngineInput: Base;
  },
  input: Parameters<typeof resolveProjectionOverrides>[2] & {
    brokerageWithdrawals?: z.infer<typeof brokerageWithdrawalsSchema>;
  },
) {
  const { settings, fiRate, distributionTaxRates } = payload.plan;
  return {
    ...payload.baseEngineInput,
    decumulationDefaults: buildDecumulationDefaults(
      { ...settings, fiRate },
      distributionTaxRates,
    ),
    ...(await resolveProjectionOverrides(ctx, payload.plan, input)),
    ...(input.brokerageWithdrawals && {
      brokerageWithdrawals: input.brokerageWithdrawals,
    }),
  };
}
