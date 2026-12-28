/** Reads the contribution accounts: every row, the ones that count on a day (`byAccountOpen`),
 *  or the active ones by whether their type is known. */
import { eq, asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { contributionsByType } from "@/lib/pure/accounts/tax-buckets/unknown-type-rows";
import { byAccountOpen } from "@/lib/pure/contributions/closed-accounts";
import { contributionSubType } from "@/lib/pure/contributions/contribution-sub-type";
import { listJobs } from "@/server/data/people";
import type { Reads } from "@/server/data/request-scope";

/** Every contribution account in id order, inactive ones too, each with the sub-type it counts by
 *  (`contributionSubType`) and what its tracked account says. */
async function readTrackedRows(db: DbOrTx) {
  const c = schema.contributionAccounts;
  const p = schema.performanceAccounts;
  const read = await db
    .select({
      row: c,
      accountOpen: p.isActive,
      trackedLabel: p.label,
      trackedSubType: p.subType,
    })
    .from(c)
    .leftJoin(p, eq(c.performanceAccountId, p.id))
    .orderBy(asc(c.id));
  return read.map(({ row, trackedSubType, ...tracked }) => ({
    ...tracked,
    row: { ...row, subType: contributionSubType(row, trackedSubType) },
  }));
}

/** Every contribution account, inactive ones too, in id order. */
export async function listContributionAccounts(db: DbOrTx) {
  return (await readTrackedRows(db)).map((r) => r.row);
}

/** Every contribution account in id order, inactive ones too, and the ids of the closed tracked
 *  accounts they pay into, in one read. A tracked account is closed when its `is_active` is off,
 *  the only close Ledgr stores. */
export async function readContributionRows(db: DbOrTx) {
  const read = await readTrackedRows(db);
  const closed = read.filter((r) => r.accountOpen === false);
  return {
    // Each row carries its tracked account's label, which names it (accountDisplayName).
    rows: read.map((r) => ({ ...r.row, trackedLabel: r.trackedLabel })),
    closedAccountIds: new Set(closed.map((r) => r.row.performanceAccountId!)),
  };
}

/** The request's shared `readContributionRows`, with only the active rows in `active`. */
async function sharedRows(reads: Reads) {
  const read = await reads.load(readContributionRows);
  return { ...read, active: read.rows.filter((r) => r.isActive) };
}

/** Every contribution account that counts on `asOf`, inactive ones too (a save can turn one
 *  on), in id order (`byAccountOpen`). */
export async function listCountingContributionAccounts(
  reads: Reads,
  asOf: Date,
) {
  const [{ rows, closedAccountIds }, jobs] = await Promise.all([
    sharedRows(reads),
    reads.load(listJobs),
  ]);
  return byAccountOpen(rows, closedAccountIds, jobs, asOf).counting;
}

/** Each contribution account's job and tracked account, inactive ones too: the Rule of 55
 *  needs a past employer's link. */
export function listJobAccountLinks(db: DbOrTx) {
  const c = schema.contributionAccounts;
  return db
    .select({ performanceAccountId: c.performanceAccountId, jobId: c.jobId })
    .from(c);
}

/** Every active contribution account by whether its type is known, in id order, and the closed
 *  accounts: a reader with no day yet splits them with `byAccountOpen` once it has one. */
export async function listActiveContributionRowsByType(reads: Reads) {
  const { active, closedAccountIds } = await sharedRows(reads);
  return { ...contributionsByType(active), closedAccountIds };
}

/** The active contribution accounts in id order: those that count on `asOf` (`counting`), and
 *  those left out because they pay into a closed account (`closed`). */
export async function listActiveContributionAccounts(reads: Reads, asOf: Date) {
  const [{ active, closedAccountIds }, jobs] = await Promise.all([
    sharedRows(reads),
    reads.load(listJobs),
  ]);
  return byAccountOpen(active, closedAccountIds, jobs, asOf);
}

/** The active contribution accounts with no job that count on `asOf`, in id order: none of
 *  them has a job that could have ended, so no jobs are read. */
export async function listPersonalContributionAccounts(
  reads: Reads,
  asOf: Date,
) {
  const { active, closedAccountIds } = await sharedRows(reads);
  const personal = active.filter((r) => r.jobId === null);
  return byAccountOpen(personal, closedAccountIds, [], asOf).counting;
}

/** The active contribution accounts that count on `asOf`, split by whether this version knows
 *  their stored type (`contributionsByType`), and the closed ones; `everyRow`: every account,
 *  inactive ones too, in id order. */
export async function getActiveContributionAccountsByType(
  reads: Reads,
  asOf: Date,
) {
  const [{ counting, closed }, { rows }] = await Promise.all([
    listActiveContributionAccounts(reads, asOf),
    sharedRows(reads),
  ]);
  return { ...contributionsByType(counting), closed, everyRow: rows };
}
