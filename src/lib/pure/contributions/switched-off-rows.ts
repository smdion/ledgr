/** Contributions switched off, whose account still holds money they put in this year. */
import type { JobLike } from "@/lib/pure/household/profiles";
import { heldInYear } from "./job-in-year";
import { isHouseholdJointRow } from "./row-pay";

/**
 * The contributions that are off (`onIds`: those that are on) into each account that none on pays
 * into, each with whose it was: its job's person, or its own. The account's money so far is
 * theirs: it still counts toward the year's saving and its limit. None for a job not held in
 * `year`, which paid nothing, or for a joint contribution, which is no one person's.
 */
export function switchedOffRows<
  R extends Parameters<typeof isHouseholdJointRow>[0] & {
    id: number;
    personId: number | null;
    performanceAccountId: number | null;
  },
>(
  everyRow: readonly R[],
  onIds: ReadonlySet<number>,
  jobs: readonly (JobLike & { id: number })[],
  year: number,
): (R & { paidBy: number })[] {
  const paidInto = new Set(
    everyRow.filter((r) => onIds.has(r.id)).map((r) => r.performanceAccountId),
  );
  return everyRow.flatMap((r) => {
    if (onIds.has(r.id) || r.performanceAccountId === null) return [];
    if (paidInto.has(r.performanceAccountId) || isHouseholdJointRow(r))
      return [];
    const job = jobs.find((j) => j.id === r.jobId);
    if (job && !heldInYear(job, year)) return [];
    const paidBy = job ? job.personId : r.personId;
    return paidBy === null ? [] : [{ ...r, paidBy }];
  });
}
