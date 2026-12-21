/** A net-pay input changed: renew the extra-paycheck net pay the active Salary Profile saves. */
import type { Db } from "@/lib/db";
import { log } from "@/lib/logger";
import { netPaySnapshot } from "@/lib/pure/paycheck/extra-paycheck-pay";
import { activeProfileId } from "@/server/data/active-profile";
import { materializeExtraPaycheckSavings } from "@/server/services/budget/extra-paycheck-materializer";
import { materializeBudgetIncomeAdjustments } from "@/server/services/budget/budget-income-materializer";
import { storableNetPay } from "@/server/services/paycheck/storable-net-pay";
import {
  existingJobKeys,
  mergeSalaryEntries,
} from "@/server/services/profiles/salary-entry-writes";

type Scope = { db: Db; scope: { asOf: Date } };
type SalaryProfileRow = Awaited<ReturnType<typeof mergeSalaryEntries>>;
const SNAPSHOT_KEYS = [
  "baseNetPayPerCheck",
  "baseYear",
  "payPeriod",
  "anchorPayDate",
] as const;

/** Rewrites the rows each extra paycheck adds: Savings' planned rows and the budget's extra income. */
export async function rebuildExtraPaycheckRows(db: Db, asOf: Date) {
  await materializeExtraPaycheckSavings(db, asOf);
  await materializeBudgetIncomeAdjustments(db, asOf);
}

/** Saves each routed job's net pay per check in the active Salary Profile where it differs from the
 *  saved one. Rebuilds nothing. Best effort: never fails the edit already written. */
export async function renewNetPaySnapshot({
  db,
  scope,
}: Scope): Promise<{ row?: SalaryProfileRow; changed: boolean }> {
  try {
    const profileId = await activeProfileId(db, "salary");
    if (profileId === null) return { changed: false };
    const renewed: string[] = [];
    // Re-read in the write's transaction: a concurrent patch to another job's entry stays.
    const row = await mergeSalaryEntries(db, profileId, async (read, tx) => {
      renewed.length = 0;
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
        const pay = await storableNetPay(tx, Number(jobIdStr), scope.asOf);
        if ("refusal" in pay) {
          log("warn", "net_pay_snapshot_kept", { jobIdStr, why: pay.refusal });
          continue;
        }
        const snapshot = netPaySnapshot(pay, scope.asOf);
        if (SNAPSHOT_KEYS.every((k) => routing[k] === snapshot[k])) continue;
        salaries[jobIdStr] = {
          ...entry,
          extraPaycheckRouting: { ...routing, ...snapshot },
        };
        renewed.push(jobIdStr);
      }
      return renewed.length > 0 ? salaries : null;
    });
    return renewed.length > 0 ? { row, changed: true } : { changed: false };
  } catch (err) {
    // No tax bracket yet mid-edit, say: the saved net pay stays until the next edit.
    log("warn", "net_pay_snapshot_renewal_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return { changed: false };
  }
}

/** After a write to a net-pay input: renews the saved net pay, and its rows when it changed.
 *  `contributionProfileId`: the profile written; nothing is renewed unless it is the active one. */
export async function netPayInputChanged(
  ctx: Scope,
  contributionProfileId?: number,
) {
  if (
    contributionProfileId !== undefined &&
    (await activeProfileId(ctx.db, "contribution")) !== contributionProfileId
  )
    return;
  const renewed = await renewNetPaySnapshot(ctx);
  if (renewed.changed)
    await afterWrite("net_pay_rows_rebuild_failed", () =>
      rebuildExtraPaycheckRows(ctx.db, ctx.scope.asOf),
    );
}

/** Runs a step after a write that committed: the write stands, so a failure is logged. */
async function afterWrite(event: string, step: () => Promise<unknown>) {
  try {
    await step();
  } catch (err) {
    log("warn", event, {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Awaits `write` to a net-pay input, then netPayInputChanged; returns what `write` returned. */
export async function renewedAfter<T>(
  ctx: Scope,
  write: Promise<T>,
  contributionProfileId?: number,
): Promise<T> {
  const written = await write;
  await netPayInputChanged(ctx, contributionProfileId);
  return written;
}

/** After a job edit, an active Salary Profile edit or a switch of active profiles: renews the
 *  saved net pay and rewrites the rows, which follow the active profile's routing. */
export async function renewAndRebuild(ctx: Scope) {
  const { row } = await renewNetPaySnapshot(ctx);
  await rebuildExtraPaycheckRows(ctx.db, ctx.scope.asOf);
  return row;
}

/** After a Versions restore or import committed: renewAndRebuild on the restored data, as its
 *  active profiles are. */
export function renewAfterRestore(ctx: Scope) {
  return afterWrite("net_pay_rows_after_restore_failed", () =>
    renewAndRebuild(ctx),
  );
}
