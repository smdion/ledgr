import { planPeople } from "@/lib/pure/household/plan-people";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { plannedJobs } from "@/lib/pure/household/profiles";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { getAllPeople, listJobs } from "@/server/data/people";
import type { Reads } from "@/server/data/request-scope";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { listAppSettings } from "@/server/data/settings";
import { getLatestSnapshotHead } from "@/server/data/snapshots";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";

/** Who the active Retirement Profile's plan is for (`planPeople`, in the plan's first year), with
 *  this year's filing status and the plan's jobs, without building the plan. */
export async function loadPlanHousehold(reads: Reads, asOf: Date) {
  const [everyone, allJobs, appSettings, snapshot] = await Promise.all([
    reads.load(getAllPeople),
    reads.load(listJobs),
    reads.load(listAppSettings),
    reads.load(getLatestSnapshotHead),
  ]);
  const settings = await loadActiveRetirementSettings(
    reads,
    appSettings,
    getPrimaryPerson(everyone)?.id ?? null,
  );
  const { status } = thisYearFilingStatus(appSettings, settings?.filingStatus);
  const jobs = plannedJobs(allJobs, asOf);
  const start = snapshot ? parseLocalDateOnly(snapshot.snapshotDate) : asOf;
  const people = planPeople(everyone, {
    status,
    jobs,
    year: start.getFullYear(),
  });
  return { people, status, jobs, settings };
}
