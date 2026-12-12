/** The plan as the Retirement page and the dashboard send it
 *  (usePlanEngineInput), so the chat's retirement tools run on the same
 *  input and read the same cached runs. */
import { defaultDecumulationConfig } from "@/lib/config/account-types";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { storedRowId } from "@/lib/utils/stored-integer";

/** The one query of the caller planInput reads. */
type SettingsCaller = {
  settings: {
    appSettings: {
      list: () => Promise<readonly { key: string; value: unknown }[]>;
    };
  };
};

/**
 * The active profiles (absent = active, as the page's resolved ids give the
 * same rows), the page's saved snapshot pick, and the default tax
 * preference the page sends until its editor is touched.
 */
export async function planInput(caller: SettingsCaller) {
  const settings = await caller.settings.appSettings.list();
  const saved = settings.find((s) => s.key === SK_RETIREMENT_SNAPSHOT_ID);
  const snapshotId = storedRowId(saved?.value, null);
  return {
    ...(snapshotId !== null ? { snapshotId } : {}),
    decumulationDefaults: {
      withdrawalTaxPreference:
        defaultDecumulationConfig().withdrawalTaxPreference,
    },
  };
}
