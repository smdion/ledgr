/** Every saved value a plan reads that Ledgr can't use, in one list: the Retirement Profile's
 *  settings and Changes by year, the snapshot pick, and each Salary and Contribution Profile it
 *  runs on or switches to. A profile the plan doesn't read isn't checked. */
import type { Db } from "@/lib/db";
import type { StoredProblem } from "@/lib/config/stored-problems";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";
import { isUnreadableRowId } from "@/lib/utils/stored-integer";
import type { Reads } from "@/server/data/request-scope";
import { applyContribActiveFields } from "@/server/services/contributions/profile";
import {
  contributionsOn,
  type RetirementData,
} from "@/server/services/projection/engine-payload/load";
import { viewedProfileId } from "@/server/services/projection/engine-payload/plan-profile";
import { loadSwitchProfiles } from "@/server/services/projection/engine-payload/profile-switches";
import {
  loadSavedOverrideRows,
  savedSetRows,
  unreadableYear,
} from "@/server/services/projection/saved-override-rows";
import { profileProblems, salaryProblems } from "./profile-problems";
import {
  changesByYearProblems,
  retirementProblems,
} from "./retirement-problems";

/** A run that sent no snapshot reads the saved pick, so that has to be an id. */
function snapshotProblems(data: RetirementData): StoredProblem[] {
  const pick = data.allAppSettings.find(
    (row) => row.key === SK_RETIREMENT_SNAPSHOT_ID,
  )?.value;
  if (data.readUnder.snapshotId !== undefined || !isUnreadableRowId(pick))
    return [];
  return [
    {
      record: "Retirement",
      problem: "the Portfolio Snapshot is saved in a form Ledgr can't read",
      fix: "snapshot",
    },
  ];
}

export async function planProblems(
  db: Db,
  loaded: RetirementData,
  plan: { retirementProfileId?: number; asOf: Date },
  reads: Reads,
): Promise<StoredProblem[]> {
  const data = contributionsOn(loaded, plan.asOf);
  const id = viewedProfileId(data.retProfiles, plan.retirementProfileId);
  const profile = data.retProfiles.find((p) => p.id === id);
  const mine = <R extends { profileId: number | null }>(rows: readonly R[]) =>
    rows.filter((row) => id !== null && row.profileId === id);

  const switches = mine(data.salaryOverrideRows).filter(
    (o) => o.contributionProfileId !== null || o.salaryProfileId !== null,
  );
  const { switchProfileMap, switchSalaryProfileMap } = await loadSwitchProfiles(
    db,
    switches,
  );
  const saved = mine(await reads.load(loadSavedOverrideRows));
  const found = [
    ...retirementProblems({
      profile,
      settings: pickProfileSettingsRow(data.retSettings, id),
      profilePeople: mine(data.retProfilePeople),
      people: data.people,
    }),
    ...changesByYearProblems(
      profile,
      saved
        .flatMap(
          (set) => savedSetRows(set.overrideType, set.overrides).unreadable,
        )
        .map(unreadableYear),
    ),
    ...snapshotProblems(data),
  ];
  for (const p of [data.salaryProfileRow, ...switchSalaryProfileMap.values()])
    found.push(...(await salaryProblems(db, p)));
  for (const p of [data.contributionProfileRow, ...switchProfileMap.values()]) {
    if (!p) continue;
    const entries = readContributionActiveFields(
      p.contributionActiveFields,
      p.id,
    );
    const rows = applyContribActiveFields(
      data.contributionAccounts.known,
      entries.contributionAccounts,
    );
    found.push(...(await profileProblems(db, p, rows)));
  }
  return found;
}
