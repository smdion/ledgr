/** Stored contribution accounts the readers outside the projection note, each named: one of a type
 *  this version doesn't know (left out), a joint one with no job on Payroll Deduction (read as
 *  outside payroll), one into a closed account and one with no pay to run on (read as $0). */
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import type { ContributionMethod } from "@/lib/config/enum-values";
import { logWarnOnce } from "@/lib/logger";
import { getAllPeople, listJobs } from "@/server/data/people";
import { listTrackedAccounts } from "@/server/data/account-names";
import { readsOf, type RequestScope } from "@/server/data/request-scope";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import {
  contributionsByType,
  unknownTypeContributionNote,
} from "@/lib/pure/accounts/tax-buckets/unknown-type-rows";
import { contributionAccountName } from "@/server/services/contributions/account-name";
import {
  endedJobAccountNote,
  jointPayrollReadNote,
  closedAccountNote,
  jointPercentReadNote,
  noPayScheduleNote,
  noSalaryNote,
} from "@/lib/config/display-labels";
import {
  isJointPayrollRow,
  isJointPercentRow,
  rowPaySchedule,
} from "@/lib/pure/contributions/row-pay";
import type { jointRowAmounts } from "@/lib/pure/contributions/row-amounts";
import { filterActiveJobs, hasJobEnded } from "@/lib/pure/household/profiles";

type ContributionAccountRow = typeof schema.contributionAccounts.$inferSelect;

/** One text per account in `rows`, each named as the Contributions page
 *  names it and worded by `word`; no rows, no reads. */
async function accountTexts(
  db: DbOrTx,
  rows: readonly ContributionAccountRow[],
  word: (name: string, accountType: string) => string,
): Promise<string[]> {
  if (rows.length === 0) return [];
  const [people, jobs, performanceAccounts] = await Promise.all([
    getAllPeople(db),
    listJobs(db),
    listTrackedAccounts(readsOf(db)),
  ]);
  const performanceAccountsById = new Map(
    performanceAccounts.map((p) => [p.id, p]),
  );
  const nameMap = new Map(people.map((p) => [p.id, p.name]));
  return rows.map((row) =>
    word(
      contributionAccountName(row, { performanceAccountsById, jobs }, nameMap),
      row.accountType,
    ),
  );
}

/** The known active accounts that count on the scope's day, in id order, as a page that reads
 *  them itself (Contributions, Paycheck) takes them, and the note for each unknown one and
 *  each joint one with no job on Payroll Deduction (isJointPayrollRow). Also every account,
 *  inactive ones too, and the active ones the page leaves out. Shared by the request. */
export function loadPageContributionAccounts(
  db: DbOrTx,
  scope: Pick<RequestScope, "asOf" | "share" | "load">,
) {
  return scope.share(
    `page-contribution-accounts:${scope.asOf.getTime()}`,
    async () => {
      const { known, unknown, closed, everyRow } =
        await getActiveContributionAccountsByType(scope, scope.asOf);
      const notes = await accountTexts(
        db,
        unknown,
        unknownTypeContributionNote,
      );
      const jointPayroll = known.filter(isJointPayrollRow);
      notes.push(
        ...(await accountTexts(db, jointPayroll, jointPayrollReadNote)),
        ...(await accountTexts(db, closed, closedAccountNote)),
      );
      return { known, notes, everyRow, leftOut: [...unknown, ...closed] };
    },
  );
}

/** The ended jobs' rows (`ended`) to note, one for each tracked account: none for an account another
 *  row (`others`) still pays into, anyone's. A row with no tracked account is noted on its own. */
function endedAccountRows<R extends { performanceAccountId: number | null }>(
  ended: readonly R[],
  others: readonly R[],
): R[] {
  const noted = new Set(others.map((r) => r.performanceAccountId));
  return ended.filter((r) => {
    if (r.performanceAccountId === null) return true;
    if (noted.has(r.performanceAccountId)) return false;
    noted.add(r.performanceAccountId);
    return true;
  });
}

/** The notes for the active rows, as a page reads them, with no pay to run on at `asOf`
 *  (noPayThisYear): a joint percent row, a per-check row with no single schedule, or a person's
 *  percent row with no job's pay (`noPay`). And one for each ended job's account. With
 *  `lacksSalaryProfile` the page says that once, in place of the per-check and percent notes. */
export async function incompleteRowNotes(
  db: DbOrTx,
  rows: readonly (ContributionAccountRow & {
    contributionMethod?: ContributionMethod | null;
  })[],
  jobs: Parameters<typeof jointRowAmounts>[1],
  asOf: Date,
  lacksSalaryProfile: boolean,
): Promise<string[]> {
  const activeJobs = filterActiveJobs(jobs, asOf);
  const endedJobs = new Set(
    jobs.filter((j) => hasJobEnded(j, asOf)).map((j) => j.id),
  );
  const isEnded = (r: (typeof rows)[number]) =>
    r.jobId !== null && endedJobs.has(r.jobId);
  const ended = rows.filter((r) => r.isActive && isEnded(r));
  const active = rows.filter((r) => r.isActive && !isEnded(r));
  const scheduleOf = (r: (typeof active)[number]) =>
    rowPaySchedule(r, activeJobs);
  const joint = active.filter(isJointPercentRow);
  const needsPay = lacksSalaryProfile ? [] : active;
  const percent = needsPay.filter((r) => scheduleOf(r).noPay);
  const perCheck = needsPay.filter(
    (r) => scheduleOf(r).incomplete && !isJointPercentRow(r),
  );
  return [
    ...(await accountTexts(db, joint, jointPercentReadNote)),
    ...(await accountTexts(db, perCheck, noPayScheduleNote)),
    ...(await accountTexts(db, percent, noSalaryNote)),
    ...(await accountTexts(
      db,
      endedAccountRows(ended, active),
      endedJobAccountNote,
    )),
  ];
}

/** Why a job's net pay per check can't be figured: its deduction for an
 *  account of an unknown type isn't counted, so the figure would be
 *  too high. */
function unknownTypeDeductionNote(name: string, accountType: string): string {
  return `${name} is saved as account type "${accountType}", which this version doesn't know, so its paycheck deduction can't be counted and the net pay per check isn't shown. Update Ledgr to a version that knows this type.`;
}

/** A job's and its person's accounts (`job`, `personal`) of a known type,
 *  and why its net pay isn't shown (`notes`, logged) when one isn't. */
export async function jobContributionsByType(
  db: DbOrTx,
  rows: { job: ContributionAccountRow[]; personal: ContributionAccountRow[] },
) {
  const job = contributionsByType(rows.job);
  const personal = contributionsByType(rows.personal);
  const unknown = [...job.unknown, ...personal.unknown];
  const notes = await accountTexts(db, unknown, unknownTypeDeductionNote);
  if (unknown.length > 0)
    logWarnOnce(
      "net_pay_unknown_account_type",
      unknown.map((r) => r.id).join(),
      {
        accountIds: unknown.map((r) => r.id),
      },
    );
  return { job: job.known, personal: personal.known, notes };
}
