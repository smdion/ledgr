/** The plan as the Retirement page and the dashboard send it
 *  (usePlanEngineInput), so the chat's retirement tools run on the same
 *  input and read the same cached runs. */
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { savedPlanInputOf } from "@/lib/pure/retirement/saved-plan-input";

/** The one query of the caller planInput reads. */
type SettingsCaller = {
  settings: {
    appSettings: {
      list: () => Promise<readonly { key: string; value: unknown }[]>;
    };
  };
};

/** The saved plan input, from the snapshot pick the caller reads. */
export async function planInput(caller: SettingsCaller) {
  const settings = await caller.settings.appSettings.list();
  const saved = settings.find((s) => s.key === SK_RETIREMENT_SNAPSHOT_ID);
  return savedPlanInputOf(saved?.value);
}
