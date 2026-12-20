import * as schema from "@/lib/db/schema";
import { type AccountCategory } from "@/lib/config/account-types";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import { contributionsByType } from "@/lib/pure/accounts/tax-buckets/unknown-type-rows";
import {
  mergeSalaryProfileJobFields,
  NO_YEAR_PAY,
  thisYearJobPay,
} from "@/lib/pure/household/compensation";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { listTrackedAccounts } from "@/server/data/account-names";
import type { Db } from "@/lib/db";
import type { Reads } from "@/server/data/request-scope";

/** A live contribution account row: its type narrowed and parent category resolved,
 *  with no contributionMethod/contributionValue (resolveProfile adds them). */
type LiveContributionRow = Omit<
  typeof schema.contributionAccounts.$inferSelect,
  "accountType" | "parentCategory"
> & {
  accountType: AccountCategory;
  parentCategory: string;
};

/**
 * Live contribution data for profile resolution: the base profiles layer onto, so it
 * never reflects a Plan's salary (see applyActiveSalary). Salaries come from the globally
 * active Salary Profile, never a caller-picked one.
 */
export async function loadLiveContribData(db: Db, asOf: Date, reads: Reads) {
  const [allJobs, allContributions, allPeople, allPerfAccounts] =
    await Promise.all([
      db.select().from(schema.jobs),
      db.select().from(schema.contributionAccounts),
      db.select().from(schema.people),
      listTrackedAccounts(reads),
    ]);
  const activeContributions = allContributions.filter((c) => c.isActive);
  const perfAccountMap = new Map(allPerfAccounts.map((pa) => [pa.id, pa]));

  const salaryProfileActiveMap = await loadEffectiveSalaryProfile(db, null);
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

  // ContribRow-compatible rows for aggregation: active, of a type this version
  // knows (the Contributions page names any other; the projection does too).
  const contribs: LiveContributionRow[] =
    contributionsByType(activeContributions).known;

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
