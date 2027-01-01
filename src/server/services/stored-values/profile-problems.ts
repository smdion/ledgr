/** What a Salary or Contribution Profile holds that Ledgr can't read, each entry by its job's,
 *  account's or deduction's name. Names are read only when there is something to name; an entry
 *  whose job or account is gone is read by nothing, so it stops nothing. */
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import type { StoredProblem } from "@/lib/config/stored-problems";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import type { UnreadableSalaryEntries } from "@/lib/db/stored-salary-entries";
import { hasNegativeMatch } from "@/lib/pure/contributions/contribution-amount";
import { listTrackedAccounts } from "@/server/data/account-names";
import { listContributionAccounts } from "@/server/data/contribution-accounts";
import { getAllPeople, listJobs } from "@/server/data/people";
import { readsOf } from "@/server/data/request-scope";
import { accountNamesOf } from "@/server/services/contributions/account-name";
import { refuseStoredProblems } from "./refusal";

const UNREADABLE = "saved in a form Ledgr can't read";

export async function salaryProblems(
  db: DbOrTx,
  profile: { name: string; unreadable: UnreadableSalaryEntries } | null,
): Promise<StoredProblem[]> {
  if (!profile) return [];
  const { root, entries } = profile.unreadable;
  const record = `Salary Profile "${profile.name}"`;
  if (root)
    return [
      { record, problem: `its salaries are ${UNREADABLE}`, fix: "salary" },
    ];
  if (Object.keys(entries).length === 0) return [];
  return (await listJobs(db))
    .filter((job) => String(job.id) in entries)
    .map((job) => ({
      record,
      problem: `the salary for ${job.employerName} is ${UNREADABLE}`,
      fix: "salary",
    }));
}

type ContributionProfileRow = typeof schema.contributionProfiles.$inferSelect;

/** Each contribution account's name, by id. */
async function accountNames(db: DbOrTx): Promise<Map<string, string>> {
  const [rows, tracked, jobs, people] = await Promise.all([
    listContributionAccounts(db),
    listTrackedAccounts(readsOf(db)),
    listJobs(db),
    getAllPeople(db),
  ]);
  return accountNamesOf({
    accounts: rows,
    jobs,
    performanceAccounts: tracked,
    people,
  });
}

/** The entries of a profile that can't be read. */
export async function contributionProblems(
  db: DbOrTx,
  profile: ContributionProfileRow | null,
): Promise<StoredProblem[]> {
  if (!profile) return [];
  const { root, buckets, entries } = readContributionActiveFields(
    profile.contributionActiveFields,
    profile.id,
  ).unreadable;
  if (!root && buckets.length === 0 && entries.length === 0) return [];
  const problem = (what: string): StoredProblem => ({
    record: `Contribution Profile "${profile.name}"`,
    problem: `${what} ${UNREADABLE}`,
    fix: "contributions",
  });
  if (root) return [problem("its contributions and deductions are")];
  const lines = schema.paycheckDeductions;
  const deductions = await db.select().from(lines).orderBy(lines.id);
  const names = {
    contributionAccounts: await accountNames(db),
    deductions: new Map(deductions.map((d) => [String(d.id), d.deductionName])),
  };
  return [
    ...buckets.map((bucket) =>
      problem(
        `its ${bucket === "deductions" ? "deductions" : "contributions"} are`,
      ),
    ),
    ...entries.flatMap(({ bucket, id }) => {
      const name = names[bucket].get(id);
      const kind = bucket === "deductions" ? "deduction" : "contribution";
      return name === undefined ? [] : [problem(`the ${kind} for ${name} is`)];
    }),
  ];
}

/** The entries of `profile`, and the employer matches among `rows`, that can't be used. */
export const profileProblems = async (
  db: DbOrTx,
  profile: ContributionProfileRow | null,
  rows: Parameters<typeof matchProblems>[2],
): Promise<StoredProblem[]> => [
  ...(await contributionProblems(db, profile)),
  ...(await matchProblems(db, profile, rows)),
];

/** Stops a page that computes on `profile` when it holds one of `profileProblems`. */
export async function refuseContributionProblems(
  ...on: Parameters<typeof profileProblems>
): Promise<void> {
  refuseStoredProblems(await profileProblems(...on));
}

/** The employer matches among a profile's `rows` (its entries applied) that can't be used: one of
 *  a type Ledgr doesn't have, or one below 0. */
async function matchProblems(
  db: DbOrTx,
  profile: ContributionProfileRow | null,
  rows: readonly (Parameters<typeof hasNegativeMatch>[0] & {
    id: number;
    unknownMatchType?: string;
  })[],
): Promise<StoredProblem[]> {
  const bad = rows.filter(
    (r) => r.unknownMatchType !== undefined || hasNegativeMatch(r),
  );
  if (!profile || bad.length === 0) return [];
  const names = await accountNames(db);
  return bad.map(({ id, unknownMatchType }) => ({
    record: `Contribution Profile "${profile.name}"`,
    problem:
      unknownMatchType === undefined
        ? `the employer match for ${names.get(String(id))} is saved below 0`
        : `the employer match for ${names.get(String(id))} is saved as "${unknownMatchType}", which isn't a choice in Ledgr`,
    fix: "contributions",
  }));
}
