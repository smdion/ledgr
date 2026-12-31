/** The projection's notes naming each contribution account whose employer
 *  match is saved below 0, in the active or a switched-to Contribution
 *  Profile; the match is read as none and the stored value is kept. */
import type * as schema from "@/lib/db/schema";
import { CONTRIBUTION_PROFILE_PLACE } from "@/lib/config/profile-tabs";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import { hasNegativeMatch } from "@/lib/pure/contributions/contribution-amount";
import type { RetirementData } from "@/server/services/projection/engine-payload/load";
import { contributionAccountName } from "./account-name";
import { applyContribActiveFields } from "./profile";

/** One note per account and profile it is read in (the active one, or one a
 *  "Changes by year" row switches to), naming both. */
export function negativeMatchNotes(
  data: RetirementData,
  switchProfiles: Iterable<typeof schema.contributionProfiles.$inferSelect>,
): string[] {
  const performanceAccountsById = new Map(
    data.perfAccounts.map((p) => [p.id, p]),
  );
  const nameMap = new Map(data.people.map((p) => [p.id, p.name]));
  const notes = new Set<string>();
  for (const profile of [data.contributionProfileRow, ...switchProfiles]) {
    if (!profile) continue;
    const entries = readContributionActiveFields(
      profile.contributionActiveFields,
      profile.id,
    ).contributionAccounts;
    const rows = data.contributionAccounts.known;
    for (const row of applyContribActiveFields(rows, entries)) {
      if (!hasNegativeMatch(row)) continue;
      const account = contributionAccountName(
        row,
        { performanceAccountsById, jobs: data.allJobs },
        nameMap,
      );
      notes.add(
        `${account}'s employer match in the Contribution Profile "${profile.name}" is below 0, which no employer pays, so the projection counts no match for it there. Set its match on ${CONTRIBUTION_PROFILE_PLACE} with that profile open.`,
      );
    }
  }
  return [...notes];
}
