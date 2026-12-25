/**
 * The stress test: the plan's one engine input run at fixed returns as it is, then with its
 * growth rates moved down (Weak markets) and up (Strong markets). Projection Health's table and
 * the stress test reading both read it.
 */
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { runStressTestScenarios } from "@/lib/pure/simulation/stress-test-run";
import {
  prepareEngineInput,
  prepareProjectionRun,
  setupNotes,
} from "./projection-run";
import { returnRateSummary } from "./projection-metadata";

type Ctx = Parameters<typeof prepareProjectionRun>[0];

/** The runs, and the growth rate schedule by age the page's table shows beside them (null
 *  with no run). */
export async function stressTestRun(
  ctx: Ctx,
  input?: { selection?: ProfileSelection; snapshotId?: number },
) {
  const { payload } = await prepareProjectionRun(ctx, {
    selection: input?.selection,
    snapshotId: input?.snapshotId,
  });
  if (!payload)
    return {
      output: { plan: null, scenarios: [], retirementAge: null },
      schedule: null,
    };
  // With no return rate set, the shifted return table has no band for today's age.
  if (payload.notConfigured)
    return {
      output: {
        plan: null,
        scenarios: [],
        retirementAge: null,
        notConfigured: payload.notConfigured,
      },
      schedule: null,
    };

  // The engine input the nest egg reading runs: the household's saved withdrawal settings
  // and Changes by year. Every row runs it, with only the growth rates moved.
  const resolved = await prepareEngineInput(ctx, payload, {
    decumulationDefaults: { withdrawalTaxPreference: {} },
  });
  const { plan, scenarios } = runStressTestScenarios(resolved);

  return {
    output: {
      plan,
      scenarios,
      retirementAge: payload.planWithdrawalsStartAge,
      // The input's setup notes (inputWarnings), each once: it runs the
      // saved withdrawal settings and Changes by year, never the page's
      // edits.
      notes: setupNotes([resolved], []),
    },
    // The schedule the Retirement page's projection response carries.
    schedule: returnRateSummary(
      payload.relevantReturnRates,
      payload.age,
      payload.planWithdrawalsStartAge,
    ).schedule,
  };
}
