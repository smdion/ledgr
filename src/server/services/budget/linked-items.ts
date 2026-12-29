import { loadCapHousehold } from "@/server/services/contributions/cap-household";
import { loadKnownYear } from "@/server/services/contributions/known-year";
import { capForRequest } from "@/lib/pure/contributions/cap-request";
import { getAllPeople, listJobs } from "@/server/data/people";
import { computeValue } from "@/lib/pure/contributions/contribution-caps";
import { listActiveContributionAccounts } from "@/server/data/contribution-accounts";
import { readsOf } from "@/server/data/request-scope";
import { contributionAmountUnreadable } from "@/lib/db/stored-active-fields";
import type { ProfilePair } from "@/server/services/profile-selection";
import { filterActiveJobs, whatIfForJob } from "@/lib/pure/household/profiles";
import type { ContributionResolutionStatus } from "@/lib/config/contribution-resolution-labels";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import {
  type SalaryOverrideEntry,
  type SalaryActiveMap,
  NO_YEAR_PAY,
  applySandboxSalaryEntries,
  thisYearJobPay,
} from "@/lib/pure/household/compensation";
import {
  loadAndApplyContribProfile,
  applyContribActiveFields,
} from "@/server/services/contributions/profile";
import { classifyContributionResolution } from "@/lib/pure/contributions/profile-fields";
import {
  noPayThisYear,
  rowPaySchedule,
} from "@/lib/pure/contributions/row-pay";
import type { Db } from "@/lib/db";
import { computeAnnualContribution } from "@/lib/pure/contributions/contribution-amount";

/**
 * Per-column amounts for linked budget items via the contribution-account resolution, not
 * the stale raw `amounts`, under the caller's resolved `profiles` pair (same in every
 * column). `opts` sandbox values (What-If) layer on top. `scope.asOf` picks limits/jobs.
 */
export async function resolveLinkedBudgetItemAmounts<
  T extends {
    id: number;
    contributionAccountId: number | null;
    amounts: unknown;
  },
>(
  { db, scope }: { db: Db; scope: { asOf: Date } },
  items: T[],
  numColumns: number,
  profiles: ProfilePair,
  opts?: {
    sandboxContribActiveFields?: Record<string, { contributionValue: string }>;
    sandboxSalaryEntries?: Record<string, SalaryOverrideEntry> | null;
  },
): Promise<
  (T & {
    amounts: number[];
    contribStatus: ContributionResolutionStatus[] | null;
  })[]
> {
  const linkedContributionIds = new Set(
    items
      .filter((i) => i.contributionAccountId != null)
      .map((i) => i.contributionAccountId!),
  );
  if (linkedContributionIds.size === 0) {
    return items.map((i) => ({
      ...i,
      amounts: i.amounts as number[],
      contribStatus: null,
    }));
  }

  const reads = readsOf(db);
  const day = await listActiveContributionAccounts(reads, scope.asOf);
  const rawContribs = day.counting;
  const rawContributionIds = new Set(rawContribs.map((c) => c.id));
  const allJobs = await reads.load(listJobs);
  const effectiveSalaryMap: SalaryActiveMap = applySandboxSalaryEntries(
    opts?.sandboxSalaryEntries,
    new Map(),
  );

  // The active pair, computed once — every column shows the same figure.
  // (`amounts`/`contribStatus` below repeat it per column for the API shape.)
  const contributionMonthlyById = new Map<number, number>();
  const incompleteIds = new Set<number>();
  const salaryProfileActiveMap = await loadEffectiveSalaryProfile(
    db,
    profiles.salaryProfileId,
  );
  const profileResult = await loadAndApplyContribProfile(
    db,
    profiles.contribProfileId,
    rawContribs,
    allJobs,
    salaryProfileActiveMap,
  );
  // The IRS-limit cap pass: these lines show the capped contribution.
  const activeContributions = capForRequest(
    applyContribActiveFields(
      profileResult.contribs,
      opts?.sandboxContribActiveFields ?? {},
      true,
    ),
    await loadCapHousehold(db, await getAllPeople(db), null, scope.asOf),
    profileResult.jobs,
    salaryProfileActiveMap,
    effectiveSalaryMap,
    await loadKnownYear(db, scope.asOf, reads),
  );
  const activeContributionIds = new Set(activeContributions.map((c) => c.id));
  const activeJobs = filterActiveJobs(profileResult.jobs, scope.asOf);

  // Base salary only (a bonus check isn't monthly cash flow); What-If: current job only.
  const salaryOf = (j: (typeof activeJobs)[number]) => {
    const whatIf = whatIfForJob(j, activeJobs, scope.asOf, effectiveSalaryMap);
    const year = scope.asOf.getFullYear();
    const pay = thisYearJobPay(j, salaryProfileActiveMap, whatIf, year);
    return (pay ?? NO_YEAR_PAY).salary;
  };

  for (const c of activeContributions) {
    if (!linkedContributionIds.has(c.id)) continue;
    const schedule = rowPaySchedule(c, activeJobs);
    const { periodsPerYear: jobPeriodsPerYear, job } = schedule;
    if (noPayThisYear(schedule)) {
      incompleteIds.add(c.id);
      contributionMonthlyById.set(c.id, 0);
      continue;
    }
    // A complete row with no job is a dollar amount: it reads no salary.
    const salary = job ? salaryOf(job) : 0;
    const annual = computeAnnualContribution(
      c.contributionMethod,
      computeValue(c),
      salary,
      jobPeriodsPerYear,
    );
    contributionMonthlyById.set(c.id, annual / 12);
  }

  const statusById = new Map<number, ContributionResolutionStatus>();
  for (const accountId of linkedContributionIds) {
    statusById.set(
      accountId,
      classifyContributionResolution(
        accountId,
        rawContributionIds,
        profileResult.contribActiveFields,
        activeContributionIds,
        incompleteIds,
        contributionAmountUnreadable(profileResult.unreadable),
      ),
    );
  }

  return items.map((i) => {
    if (i.contributionAccountId == null) {
      return { ...i, amounts: i.amounts as number[], contribStatus: null };
    }
    const accountId = i.contributionAccountId;
    const amounts = Array.from(
      { length: numColumns },
      () => contributionMonthlyById.get(accountId) ?? 0,
    );
    const contribStatus = Array.from(
      { length: numColumns },
      () => statusById.get(accountId) ?? "ok",
    );
    return { ...i, amounts, contribStatus };
  });
}
