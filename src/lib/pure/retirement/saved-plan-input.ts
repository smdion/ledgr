/** The saved plan as a projection input: what the Retirement page sends with no edits
 *  (usePlanEngineInput), so a reading built on the server reads the same cached runs. */
import { storedRowId } from "@/lib/utils/stored-integer";

/**
 * The active profiles (absent = active, as the page's resolved ids give the same rows) and the
 * saved snapshot pick (unreadable = the latest, as on the page).
 */
export function savedPlanInputOf(snapshotPick: unknown) {
  const snapshotId = storedRowId(snapshotPick, null);
  return snapshotId !== null ? { snapshotId } : {};
}
