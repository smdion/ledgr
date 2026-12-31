import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";
import type * as schema from "@/lib/db/schema";
import type { listTrackedAccounts } from "@/server/data/account-names";

type TrackedAccounts = Awaited<ReturnType<typeof listTrackedAccounts>>;
type NamedAccount = Pick<
  typeof schema.contributionAccounts.$inferSelect,
  | "performanceAccountId"
  | "jobId"
  | "personId"
  | "accountType"
  | "subType"
  | "label"
>;
type NamingJob = Pick<
  typeof schema.jobs.$inferSelect,
  "id" | "personId" | "endDate" | "isSpeculative" | "employerName"
>;

/**
 * A contribution account's name before sibling disambiguation: its linked
 * performance account's label, else one built from its type, label and
 * institution (for an unlinked row, its own job's employer, else its owner's current one).
 */
export function contributionAccountName(
  row: NamedAccount,
  live: {
    performanceAccountsById: ReadonlyMap<number, TrackedAccounts[number]>;
    jobs: readonly NamingJob[];
  },
  nameMap: Map<number, string>,
): string {
  const linked =
    row.performanceAccountId != null
      ? live.performanceAccountsById.get(row.performanceAccountId)
      : undefined;
  const institution =
    linked?.institution ??
    live.jobs.find((j) => j.id === row.jobId)?.employerName ??
    live.jobs.find(
      (j) => j.personId === row.personId && !j.endDate && !j.isSpeculative,
    )?.employerName ??
    "";
  // A row with its own personId is person-specific (limits are per person) even
  // under a jointly tracked account, so it gets its owner's label; joint rows
  // (personId null) take the account's owner from its parts (portfolio-labels.ts).
  return portfolioAccountLabel(
    {
      accountType: row.accountType,
      subType: row.subType,
      label: row.label,
      institution,
    },
    linked,
    row.personId,
    nameMap,
  );
}

/** Each contribution account's name (contributionAccountName), by id. */
export function accountNamesOf({
  accounts,
  jobs,
  performanceAccounts,
  people,
}: {
  accounts: readonly (NamedAccount & { id: number })[];
  jobs: readonly NamingJob[];
  performanceAccounts: TrackedAccounts;
  people: readonly { id: number; name: string }[];
}): Map<string, string> {
  const performanceAccountsById = new Map(
    performanceAccounts.map((p) => [p.id, p]),
  );
  const nameMap = new Map(people.map((p) => [p.id, p.name]));
  return new Map(
    accounts.map((account) => [
      String(account.id),
      contributionAccountName(
        account,
        { performanceAccountsById, jobs },
        nameMap,
      ),
    ]),
  );
}
