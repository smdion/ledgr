import { TRPCError } from "@trpc/server";
import { inArray } from "drizzle-orm";
import {
  SKIPPED_AMOUNT_REASONS,
  type LinkedEditRefusal,
} from "@/lib/config/display-labels/budget-saves";
import * as schema from "@/lib/db/schema";
import {
  cannotChangeEntry,
  mergeActiveFieldsIfPresent,
} from "@/server/services/contributions/active-field-writes";
import type { ContribSaveChecker } from "@/server/services/contributions/caps";
import {
  applySalaryProfileRow,
  mergeSalaryProfileJobFields,
} from "@/lib/pure/household/compensation";
import { fetchEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import type { DbOrTx, Db } from "@/lib/db";
import { mergeContributionAccountEdit } from "@/lib/pure/contributions/budget-line-edit";
import { rowPaySchedule } from "@/lib/pure/contributions/row-pay";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import { listJobs } from "@/server/data/people";

/**
 * Each edited account's pay periods per year (rowPaySchedule; 0 = no schedule applies), from the
 * jobs held on `asOf` and paid by the globally active Salary Profile: the budget line's schedule.
 */
async function resolvePeriodsPerYearByAccount(
  db: DbOrTx,
  accountIds: number[],
  asOf: Date,
): Promise<Map<number, number>> {
  const [allJobs, accounts] = await Promise.all([
    listJobs(db),
    db
      .select()
      .from(schema.contributionAccounts)
      .where(inArray(schema.contributionAccounts.id, accountIds)),
  ]);
  // Pay schedules: the globally active Salary Profile's, never the Contribution Profile's.
  const salaryProfileActiveMap = applySalaryProfileRow(
    await fetchEffectiveSalaryProfile(db, null),
  );
  const activeJobs = mergeSalaryProfileJobFields(
    filterActiveJobs(allJobs, asOf),
    salaryProfileActiveMap,
  );
  return new Map(
    accounts.map((a) => [a.id, rowPaySchedule(a, activeJobs).periodsPerYear]),
  );
}

const BUCKET = "contributionAccounts";

/**
 * Write-through for a budget-linked account edited as a monthly amount: converts to the
 * account's unit into `contributionProfileId`'s active fields (caller-resolved), skipping
 * same-value writes. BAD_REQUEST, with the reason, when it can't be saved.
 */
export async function applyContributionAccountEdit(
  db: DbOrTx,
  contributionAccountId: number,
  monthlyAmount: number,
  contributionProfileId: number,
  /** The save check (assertContributionSave) — required, so no budget edit
   *  can save a contribution over its limit or a second matched split. */
  check: ContribSaveChecker,
  asOf: Date,
): Promise<void> {
  const edit = { contributionAccountId, monthlyAmount, contributionProfileId };
  const refused = await applyContributionAccountEditsBatch(
    db,
    [edit],
    check,
    asOf,
  );
  const reason = refused.get(contributionAccountId);
  if (reason)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: SKIPPED_AMOUNT_REASONS[reason],
    });
}

/**
 * Budget-linked edits as monthly amounts: one SELECT + one UPDATE per distinct profile. `db` is
 * a transaction when the caller writes other rows in the same request. Returns the accounts
 * whose edit wasn't saved, each with why (one reason an account: a request edits one profile).
 */
export async function applyContributionAccountEditsBatch(
  db: DbOrTx,
  edits: {
    contributionAccountId: number;
    monthlyAmount: number;
    contributionProfileId: number;
  }[],
  /** The save check (assertContributionSave) — required. */
  check: ContribSaveChecker,
  asOf: Date,
): Promise<Map<number, LinkedEditRefusal>> {
  const refused = new Map<number, LinkedEditRefusal>();
  if (edits.length === 0) return refused;

  const periodsByAccount = await resolvePeriodsPerYearByAccount(
    db,
    edits.map((e) => e.contributionAccountId),
    asOf,
  );

  const byProfile = new Map<number, typeof edits>();
  for (const edit of edits) {
    const list = byProfile.get(edit.contributionProfileId) ?? [];
    list.push(edit);
    byProfile.set(edit.contributionProfileId, list);
  }

  for (const [profileId, profileEdits] of byProfile) {
    const row = await mergeActiveFieldsIfPresent(
      db,
      profileId,
      async (read, tx) => {
        const before = read.contributionAccounts;
        let after = before;
        const touched: number[] = [];
        for (const edit of profileEdits) {
          const id = edit.contributionAccountId;
          // An edit can't keep what this version can't read there.
          const next = cannotChangeEntry(read, BUCKET, String(id))
            ? "unreadable-entry"
            : mergeContributionAccountEdit(
                after,
                id,
                edit.monthlyAmount,
                periodsByAccount.get(id),
              );
          if (typeof next === "string") {
            refused.set(id, next);
            continue;
          }
          after = next;
          touched.push(id);
        }
        if (after === before) return null;
        await check(tx as Db, { profileId, before, after, touched });
        return { contributionAccounts: after, deductions: read.deductions };
      },
    );
    if (!row)
      for (const e of profileEdits)
        refused.set(e.contributionAccountId, "deleted");
  }
  return refused;
}
