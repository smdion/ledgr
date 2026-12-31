import * as schema from "@/lib/db/schema";
import { type AccountCategory } from "@/lib/config/account-types";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import {
  applySalaryProfileRow,
  mergeSalaryProfileJobFields,
  NO_YEAR_PAY,
  thisYearJobPay,
} from "@/lib/pure/household/compensation";
import { fetchEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { listTrackedAccounts } from "@/server/data/account-names";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import { listJobs } from "@/server/data/people";
import type { Db } from "@/lib/db";
import type { Reads } from "@/server/data/request-scope";

/** A live contribution account row, before resolveProfile adds its method and value. */
type LiveContributionRow = Omit<
  typeof schema.contributionAccounts.$inferSelect,
  "accountType" | "parentCategory"
> & {
  accountType: AccountCategory;
  parentCategory: string;
  trackedLabel: string | null;
};

/**
 * Live contribution data, the base profiles layer onto: salaries come from the globally active
 * Salary Profile, never a Plan's or a caller's pick (see applyActiveSalary).
 */
export async function loadLiveContribData(db: Db, asOf: Date, reads: Reads) {
  const [allJobs, accounts, allPeople, allPerfAccounts] = await Promise.all([
    reads.load(listJobs),
    getActiveContributionAccountsByType(reads, asOf),
    db.select().from(schema.people),
    listTrackedAccounts(reads),
  ]);
  const allContributions = accounts.everyRow;
  const perfAccountMap = new Map(allPerfAccounts.map((pa) => [pa.id, pa]));

  const salaryProfileActiveMap = applySalaryProfileRow(
    await fetchEffectiveSalaryProfile(db, null),
  );
  const activeJobs = mergeSalaryProfileJobFields(
    filterActiveJobs(allJobs, asOf),
    salaryProfileActiveMap,
  );

  // This year's pay: its set bonus when there is one.
  const year = asOf.getFullYear();
  const jobSalaries = activeJobs.map((j) => {
    const { salary, bonusGross, totalComp } =
      thisYearJobPay(j, salaryProfileActiveMap, undefined, year) ?? NO_YEAR_PAY;
    const job = { id: j.id, personId: j.personId };
    return { job, salary, bonusGross, baseSalary: salary, totalComp };
  });

  const peopleMap = new Map(allPeople.map((p) => [p.id, p]));

  // ContribRow-compatible rows for aggregation: active and counting today, of a type this
  // version knows (the Contributions page names any other; the projection does too).
  const contribs: LiveContributionRow[] = accounts.known;

  return {
    contribs,
    jobs: activeJobs,
    namingJobs: [...activeJobs, ...allJobs], // contributionAccountName's: ended ones too
    jobSalaries,
    rawContribRows: allContributions, // All accounts (active + inactive/stubbed) for profile editor
    peopleMap,
    perfAccountMap,
    salaryProfileActiveMap,
  };
}
