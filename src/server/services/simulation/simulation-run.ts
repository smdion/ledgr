/** The trial count and tax mode a Simulation runs on, and its engine input in that tax mode. Every
 *  Simulation reads them here: the page's run, the readings' peek and the Coast FIRE runs. */
import type { Db } from "@/lib/db";
import { SK_SIMULATION_RUN_SETTINGS } from "@/lib/constants/settings-keys";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import {
  toSimpleTaxMode,
  type SimpleTaxModeParts,
} from "@/lib/pure/tax/simple-tax-mode";
import {
  readSimulationRunSettings,
  simulationRunSettingsFrom,
  type SimulationRunSettings,
} from "@/lib/pure/simulation/run-settings";
import { mergeSettingAtomically } from "@/server/data/settings";

/** Saves the Trials or the Tax Mode in one step with the other, keeping any field a newer
 *  version wrote; the pair every Simulation now runs on. */
export async function saveSimulationRunSettings(
  db: Db,
  change: Partial<SimulationRunSettings>,
): Promise<SimulationRunSettings> {
  const saved = await mergeSettingAtomically(
    db,
    SK_SIMULATION_RUN_SETTINGS,
    (stored) => ({
      ...(typeof stored === "object" && !Array.isArray(stored) ? stored : {}),
      ...change,
    }),
  );
  const { numTrials, taxMode } = readSimulationRunSettings(saved);
  return { numTrials, taxMode };
}

/** The household's saved Trials and Tax Mode, a sent one over each (a caller's own run), and the
 *  engine input in that mode: Simple runs retirement money as one tax-free pot. */
export function simulationRun(
  data: { allAppSettings: readonly { key: string; value?: unknown }[] },
  accounts: { simpleTaxMode: SimpleTaxModeParts },
  engineInput: ProjectionInput,
  sent: Partial<SimulationRunSettings> = {},
) {
  const saved = simulationRunSettingsFrom(data.allAppSettings);
  const numTrials = sent.numTrials ?? saved.numTrials;
  const taxMode = sent.taxMode ?? saved.taxMode;
  return {
    numTrials,
    taxMode,
    engineInput:
      taxMode === "simple"
        ? toSimpleTaxMode(engineInput, accounts.simpleTaxMode)
        : engineInput,
  };
}
