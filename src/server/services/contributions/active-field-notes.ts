/** The notes on what a Contribution Profile stores: matched splits (matched once) and match caps
 *  above pay (read as no cap); both kept as stored. */
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { CONTRIBUTION_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { getAllPeople, listJobs } from "@/server/data/people";
import { listTrackedAccounts } from "@/server/data/account-names";
import { readsOf, type Reads } from "@/server/data/request-scope";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import type { RetirementData } from "@/server/services/projection/engine-payload/load";
import { matchedSiblings } from "@/lib/pure/contributions/employer-match";
import { formatList } from "@/lib/utils/format-list";
import { toNumber } from "@/lib/utils/numbers";
import { PERCENT_MATCH, percentFromRate } from "@/lib/utils/match-rate";
import { matchCapAbovePayNote } from "@/lib/config/display-labels";
import { accountNamesOf } from "./account-name";
import {
  applyContribActiveFields,
  loadAndApplyContribProfile,
} from "./profile";

type ContributionProfileRow = typeof schema.contributionProfiles.$inferSelect;
type NotedProfile = Pick<
  ContributionProfileRow,
  "id" | "name" | "contributionActiveFields"
>;
type AccountRow = typeof schema.contributionAccounts.$inferSelect;
/** Each account's name, by id. */
type AccountNames = ReadonlyMap<string, string>;

/** `accounts` with the profile's entries applied. */
const profileRows = (profile: NotedProfile, accounts: readonly AccountRow[]) =>
  applyContribActiveFields(
    accounts,
    readContributionActiveFields(profile.contributionActiveFields, profile.id)
      .contributionAccounts,
  );

/** Every note on what `profile` stores, each account named as `names` has it (by id): its
 *  matched splits among `accounts` (matched once), then match caps above pay. */
export function profileNotes(
  profile: NotedProfile | null | undefined,
  accounts: readonly AccountRow[],
  names: AccountNames,
): string[] {
  if (!profile) return [];
  const rows = profileRows(profile, accounts);
  return [
    ...matchedSplitNotes(profile.name, rows, names),
    ...capAbovePayNotes(profile.name, rows, names),
  ];
}

/** One note per match group of `rows` with more than one matched split (matchedSiblings),
 *  in the profile named `profileName`. */
function matchedSplitNotes(
  profileName: string,
  rows: Parameters<typeof matchedSiblings>[0],
  accountNames: AccountNames,
): string[] {
  return matchedSiblings(rows).map((group) => {
    const splits = splitNames(group, accountNames);
    return `These splits of one account at the employer each have an employer match in the Contribution Profile "${profileName}": ${formatList(splits)}. The projection matches them once, on ${splits[0]}'s terms. Set the match on one of them only, on ${CONTRIBUTION_PROFILE_PLACE} with that profile open.`;
  });
}

/** A noted account's name. Each caller names the rows it read, so an id with no name is a
 *  bug: it throws. */
function accountNameOf(id: number, names: AccountNames) {
  const name = names.get(String(id));
  if (name === undefined) throw new Error(`Account ${id} has no name`);
  return name;
}

/** A matched group's accounts by name, the one matched on first. */
export function splitNames(
  group: { used: number; ignored: number[] },
  names: AccountNames,
): string[] {
  return [group.used, ...group.ignored].map((id) => accountNameOf(id, names));
}

/** Whether a row's percent match has a cap saved above 1 (100% of pay), which reads as no
 *  cap; the stored value is kept. */
function capAbovePay(row: AccountRow): boolean {
  return (
    row.employerMatchType === PERCENT_MATCH &&
    toNumber(row.employerMaxMatchPct) > 1
  );
}

/** One note per row of `rows` whose match cap is above pay (capAbovePay), in `profileName`. */
function capAbovePayNotes(
  profileName: string,
  rows: readonly AccountRow[],
  names: AccountNames,
): string[] {
  return rows.filter(capAbovePay).map((row) => {
    const stored = row.employerMaxMatchPct;
    const saved = percentFromRate(stored) ?? String(stored);
    return matchCapAbovePayNote(
      accountNameOf(row.id, names),
      profileName,
      saved,
    );
  });
}

/** profileNotes for a page that loads no account names: they're read only when `profile`
 *  has a note. */
export async function loadProfileNotes(
  db: DbOrTx,
  profile: NotedProfile | null | undefined,
  accounts: readonly AccountRow[],
  jobs: Parameters<typeof accountNamesOf>[0]["jobs"],
): Promise<string[]> {
  if (!profile) return [];
  const rows = profileRows(profile, accounts);
  if (matchedSiblings(rows).length === 0 && !rows.some(capAbovePay)) return [];
  const [performanceAccounts, people] = await Promise.all([
    listTrackedAccounts(readsOf(db)),
    getAllPeople(db),
  ]);
  return profileNotes(
    profile,
    accounts,
    accountNamesOf({ accounts, jobs, performanceAccounts, people }),
  );
}

/** What in `profile` can move a job's net pay (capped over the household): its matched splits,
 *  since the match counts toward the limits. */
export async function jobReadNotes(
  db: DbOrTx,
  profile: ContributionProfileRow | null | undefined,
  day: { reads: Reads; asOf: Date },
): Promise<string[]> {
  if (!profile) return [];
  const accounts = await getActiveContributionAccountsByType(
    day.reads,
    day.asOf,
  );
  const rows = profileRows(profile, accounts.known);
  if (matchedSiblings(rows).length === 0) return [];
  const [jobs, performanceAccounts, people] = await Promise.all([
    day.reads.load(listJobs),
    listTrackedAccounts(day.reads),
    getAllPeople(db),
  ]);
  const naming = {
    accounts: accounts.known,
    jobs,
    performanceAccounts,
    people,
  };
  return matchedSplitNotes(profile.name, rows, accountNamesOf(naming));
}

/** loadAndApplyContribProfile, with `notes` naming what the profile stores (profileNotes). */
export async function loadAndApplyProfileNoted(
  ...[db, profileId, ...rest]: Parameters<typeof loadAndApplyContribProfile>
) {
  const applied = await loadAndApplyContribProfile(db, profileId, ...rest);
  const [accounts, jobs] = rest;
  return {
    ...applied,
    notes: await loadProfileNotes(db, applied.profile, accounts, jobs),
  };
}

/** The projection's notes on the Contribution Profiles it reads (the active one and
 *  `switchProfiles`, by id): each profile's profileNotes. */
export function contributionProfileNotes(
  data: RetirementData,
  switchProfiles: ReadonlyMap<number, ContributionProfileRow>,
): string[] {
  const rows = data.contributionAccounts.known;
  const names = accountNamesOf({
    accounts: rows,
    jobs: data.allJobs,
    performanceAccounts: data.perfAccounts,
    people: data.people,
  });
  const profiles = [data.contributionProfileRow, ...switchProfiles.values()];
  return [
    ...new Set(
      profiles.flatMap((profile) => profileNotes(profile, rows, names)),
    ),
  ];
}
