/** The Relocation shape a scenario holds that Ledgr doesn't cover, read against the household's plan:
 *  the one check the save and the projection both make. */
import type { Db } from "@/lib/db";
import { relocationRefusal } from "@/lib/pure/retirement/relocation-refusal";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import { householdWithdrawalsStart } from "@/server/services/profiles/retirement-year";

export async function refusedRelocation(
  db: Db,
  asOf: Date,
  scenario: Parameters<typeof relocationRefusal>[0],
) {
  const [latest, withdrawalsStartYear] = await Promise.all([
    getLatestSnapshotHead(db),
    householdWithdrawalsStart(db, asOf),
  ]);
  // The projection's first year: the latest snapshot's, else today's (buildEnginePayload).
  const start = latest ? parseLocalDateOnly(latest.snapshotDate) : asOf;
  return relocationRefusal(scenario, {
    yearZero: start.getFullYear(),
    withdrawalsStartYear,
  });
}
