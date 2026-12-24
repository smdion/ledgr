import { inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { roundToCents } from "@/lib/utils/math";
import {
  cannotChangeEntry,
  mergeActiveFieldsIfPresent,
} from "@/server/services/contributions/active-field-writes";
import type { ContribSaveChecker } from "@/server/services/contributions/caps";
import { mergeSalaryProfileJobFields } from "@/lib/pure/household/compensation";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import type { DbOrTx, Db } from "@/lib/db";
import { rowPaySchedule } from "@/lib/pure/contributions/row-pay";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import { listJobs } from "@/server/data/people";

/** Inverse of computeAnnualContribution for flat-dollar methods (budget-linked accounts have
 *  jobId === null, so percent_of_salary is rejected loudly rather than written as $0). */
function computeContributionValueFromMonthly(
  method: string,
  monthlyAmount: number,
  periodsPerYear: number,
): number {
  switch (method) {
    case "fixed_monthly":
      return monthlyAmount;
    case "fixed_per_period":
      return (monthlyAmount * 12) / periodsPerYear;
    case "fixed_annual":
      return monthlyAmount * 12;
    default:
      throw new Error(
        `Cannot edit a "${method}" contribution account from a flat monthly amount`,
      );
  }
}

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
  const salaryProfileActiveMap = await loadEffectiveSalaryProfile(db, null);
  const activeJobs = mergeSalaryProfileJobFields(
    filterActiveJobs(allJobs, asOf),
    salaryProfileActiveMap,
  );
  return new Map(
    accounts.map((a) => [a.id, rowPaySchedule(a, activeJobs).periodsPerYear]),
  );
}

type Entries = Record<string, Record<string, unknown>>;
const BUCKET = "contributionAccounts";

/**
 * Pure merge of one edit into a profile's read account entries: the next entries, or
 * `null` when nothing changes (same rounded value, or no active job supplies the pay
 * schedule the method needs). No DB access, so a batch folds through one snapshot.
 */
function mergeContributionAccountEdit(
  accounts: Entries,
  contributionAccountId: number,
  monthlyAmount: number,
  /** Undefined: the account is gone, nothing to update. */
  periodsPerYear: number | undefined,
): Entries | null {
  if (periodsPerYear === undefined) return null;
  const accountFields = accounts[String(contributionAccountId)] ?? {};

  // No account-level method to fall back to — a not-yet-valued account
  // defaults to fixed_monthly, the exact unit this edit is already in.
  const method =
    (accountFields.contributionMethod as string | undefined) ?? "fixed_monthly";

  // No active job supplies a pay schedule and this isn't a user-facing save that can
  // reject: keep the value rather than write a fabricated number.
  if (periodsPerYear === 0 && method === "fixed_per_period") return null;

  const newValue = roundToCents(
    computeContributionValueFromMonthly(method, monthlyAmount, periodsPerYear),
  );

  const currentValue = accountFields.contributionValue;
  if (
    currentValue != null &&
    Math.abs(newValue - Number(currentValue)) < 0.005
  ) {
    return null;
  }

  return {
    ...accounts,
    [String(contributionAccountId)]: {
      ...accountFields,
      contributionValue: String(newValue),
      contributionMethod: method,
    },
  };
}

/**
 * Write-through for a budget-linked account edited as a monthly amount: converts to the
 * account's unit into `contributionProfileId`'s active fields (caller-resolved), skipping
 * same-value writes. For several accounts use `applyContributionAccountEditsBatch`.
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
  await applyContributionAccountEditsBatch(db, [edit], check, asOf);
}

/**
 * Budget-linked edits as monthly amounts: one SELECT + one UPDATE per distinct profile,
 * however many edits it gets. `db` should be a transaction when the caller writes other
 * rows in the same request.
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
): Promise<void> {
  if (edits.length === 0) return;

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
    // A profile gone meanwhile (stale FK) has nothing to update.
    await mergeActiveFieldsIfPresent(db, profileId, async (read, tx) => {
      const before = read.contributionAccounts;
      // Left as stored: an edit can't keep what this version can't read there.
      const edits = profileEdits.filter(
        (e) =>
          !cannotChangeEntry(read, BUCKET, String(e.contributionAccountId)),
      );
      let after = before;
      for (const e of edits)
        after =
          mergeContributionAccountEdit(
            after,
            e.contributionAccountId,
            e.monthlyAmount,
            periodsByAccount.get(e.contributionAccountId),
          ) ?? after;
      if (after === before) return null;
      const touched = edits.map((e) => e.contributionAccountId);
      await check(tx as Db, { profileId, before, after, touched });
      return { contributionAccounts: after, deductions: read.deductions };
    });
  }
}
