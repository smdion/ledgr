/** Renews the extra-paycheck net pay the active Salary Profile saves. */
import { log } from "@/lib/logger";
import { materializeExtraPaycheckSavings } from "@/server/services/budget/extra-paycheck-materializer";
import { materializeBudgetIncomeAdjustments } from "@/server/services/budget/budget-income-materializer";
import { netPaySnapshot } from "@/lib/pure/paycheck/extra-paycheck-pay";
import type * as schema from "@/lib/db/schema";
import { activeProfileId } from "@/server/data/active-profile";
import {
  computeJobNetPayPerCheck,
  requireJobNetPay,
} from "@/server/services/paycheck/job-net-pay";
import {
  existingJobKeys,
  mergeSalaryEntries,
} from "@/server/services/profiles/salary-entry-writes";

/** Refreshes the routed jobs' net-pay snapshot, only when `profileId` is the active profile (a
 *  non-active edit must not rewrite a plan). Returns the refreshed row, or undefined if none. */
export async function refreshExtraPaycheckRoutingIfActive(
  { db, scope }: { db: typeof import("@/lib/db").db; scope: { asOf: Date } },
  profileId: number,
): Promise<typeof schema.salaryProfiles.$inferSelect | undefined> {
  try {
    const activeId = await activeProfileId(db, "salary");
    if (activeId !== profileId) return undefined;
    // Re-read the row in its own transaction: a caller's in-memory `salaries`
    // could clobber a concurrent patch to another job on the same profile.
    const refreshedJobs: string[] = [];
    const row = await mergeSalaryEntries(db, profileId, async (read, tx) => {
      refreshedJobs.length = 0;
      const salaries = { ...read };
      const jobs = await existingJobKeys(tx, Object.keys(salaries));
      for (const [jobIdStr, entry] of Object.entries(salaries)) {
        const routing = entry.extraPaycheckRouting;
        if (!routing?.rules.length) continue;
        // One entry whose job is gone (a same-version restore, or a raced write) can't stop the rest.
        if (!jobs.has(jobIdStr)) {
          log("warn", "salary_entry_without_job", { profileId, jobIdStr });
          continue;
        }
        const refreshed = requireJobNetPay(
          await computeJobNetPayPerCheck(tx, Number(jobIdStr), scope.asOf),
        );
        // Wrong to store (an unknown-type deduction or an unreadable entry left out): keep it.
        if (refreshed.unstorableNotes.length > 0) continue;
        salaries[jobIdStr] = {
          ...entry,
          extraPaycheckRouting: {
            ...routing,
            ...netPaySnapshot(refreshed, scope.asOf),
          },
        };
        refreshedJobs.push(jobIdStr);
      }
      return refreshedJobs.length > 0 ? salaries : null;
    });
    if (refreshedJobs.length === 0) return undefined;
    // The rows each extra paycheck adds follow the new net pay, as extraPaycheckRouting.save's do.
    await materializeExtraPaycheckSavings(db, scope.asOf);
    await materializeBudgetIncomeAdjustments(db, scope.asOf);
    return row;
  } catch (err) {
    // A best-effort refresh (no tax bracket yet mid-edit) never fails the edit already written.
    log("warn", "salary_profile_routing_refresh_failed", {
      profileId,
      error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  }
}
