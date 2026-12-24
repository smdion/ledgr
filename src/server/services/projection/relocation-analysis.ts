/** computeRelocationAnalysis's input: the two budget/contribution scenarios. */
import { z } from "zod/v4";
import { zYear } from "@/lib/utils/zod-fields";
import { relocationQuerySchema } from "@/lib/db/shapes/relocation-scenario";
import type { RequestScope } from "@/server/data/request-scope";
import { householdWithdrawalsStart } from "@/server/services/profiles/retirement-year";
import {
  capResolvedProfile,
  loadCapHousehold,
} from "@/server/services/contributions/caps";
import type { CapPassed } from "@/lib/pure/contributions/contribution-caps";
import { loadAverageGrowthRate } from "@/server/services/simulation/growth-model";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { listBudgetItems, listBudgetProfiles } from "@/server/data/budget-rows";
import { getActiveContributionAccountsByType } from "@/server/data/contribution-accounts";
import { listAppSettings } from "@/server/data/settings";
import { calculateRelocation } from "@/lib/pure/retirement/relocation";
import { mergeSalaryProfileJobFields } from "@/lib/pure/household/compensation";
import { projectedJobPay } from "@/lib/pure/household/projected-pay";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { budgetSummaries } from "@/server/services/projection/engine-payload/display";
import { loadEffectiveSalaryProfileNoted } from "@/server/services/profiles/salary-profile-notes";
import { fetchContributionProfile } from "@/server/services/contributions/profile";
import { resolveProfile } from "@/server/services/contributions/profile";
import type { ContribRowWithActiveFields } from "@/server/services/contributions/profile";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { toNumber } from "@/lib/utils/numbers";
import { getAllPeople, listJobs } from "@/server/data/people";
import { aggregateContributionsByCategory } from "@/lib/pure/contributions/category-totals";
import {
  isRetirementMoney,
  isRetirementParent,
  type AccountCategory,
} from "@/lib/config/account-types";
import { ageInYearOf } from "@/lib/pure/household/age";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { roundToCents, sumBy } from "@/lib/utils/math";
import {
  readScenarioAmounts,
  resolveYearAdjustments,
  scenarioMonthlySpending,
} from "@/lib/pure/retirement/relocation-spending";
import { filterActiveJobs } from "@/lib/pure/household/profiles";
import { loadActiveRetirementSettings } from "@/server/data/retirement-settings";
import { loadProfilePeople } from "@/server/data/retirement-settings";
import { loadFiChoice } from "@/server/services/net-worth/fi-basis";
import {
  activeProfileRows,
  householdPersonValues,
  raiseRateFor,
} from "@/server/services/projection/engine-payload/settings-for";
import type { Db } from "@/lib/db";
import { loadProfileNotes as readNotes } from "@/server/services/contributions/active-field-notes";

/** The Relocation queries' input, plus year-specific contribution rate overrides (% of salary, sticky forward). */
export const zRelocationAnalysisInput = relocationQuerySchema.extend({
  contributionOverrides: z
    .array(
      z.object({
        year: zYear,
        rate: z.number().min(0).max(1),
        notes: z.string().optional(),
      }),
    )
    .default([]),
});

export async function computeRelocationAnalysis(
  ctx: { db: Db; scope: RequestScope },
  input: z.output<typeof zRelocationAnalysisInput>,
) {
  const [
    people,
    allJobs,
    contributionAccounts,
    snapshotData,
    allBudgetProfiles,
    allBudgetItems,
    perfAccounts,
    appSettingsRows,
  ] = await Promise.all([
    getAllPeople(ctx.db),
    listJobs(ctx.db),
    getActiveContributionAccountsByType(ctx.db),
    getLatestSnapshot(ctx.db),
    listBudgetProfiles(ctx.db),
    listBudgetItems(ctx.db),
    listPerformanceAccounts(ctx.db),
    listAppSettings(ctx.db),
  ]);
  // Retirement-only contributions of a known type (the projection notes name an unknown one).
  const perfCatMap = new Map(perfAccounts.map((p) => [p.id, p.parentCategory]));
  const allContributions = contributionAccounts.known.filter(
    (c) =>
      c.performanceAccountId != null &&
      isRetirementParent(perfCatMap.get(c.performanceAccountId)),
  );
  const primaryPerson = getPrimaryPerson(people);
  if (!primaryPerson) return { result: null, scenarios: null };
  // The active profile's row, as build-engine-payload reads it: the same assumptions as the projection.
  const settings = await loadActiveRetirementSettings(
    ctx.scope,
    appSettingsRows,
    primaryPerson.id,
  );
  if (!settings || allBudgetProfiles.length === 0)
    return { result: null, scenarios: null };
  const fi = await loadFiChoice(ctx.db, ctx.scope.asOf, appSettingsRows);

  // Each profile's column totals, linked lines resolved under a scenario's Contribution Profile
  // (none named: the active one) and the request's Salary Profile; each scenario reads its own.
  const summariesUnder = async (contributionProfileId: number | null) =>
    (
      await budgetSummaries(allBudgetProfiles, allBudgetItems, ctx.db, {
        asOf: ctx.scope.asOf,
        contributionProfileId: contributionProfileId ?? undefined,
        salaryProfileId: input.salaryProfileId ?? undefined,
      })
    ).budgetProfileSummaries;
  // The request names each scenario's picks side by side, as a stored scenario does.
  const typed = readScenarioAmounts(input);
  const current = {
    contributionProfileId: input.currentContributionProfileId,
    profileId: input.currentProfileId,
    column: input.currentBudgetColumn,
    typedMonthly: typed.current,
  };
  const relocation = {
    contributionProfileId: input.relocationContributionProfileId,
    profileId: input.relocationProfileId,
    column: input.relocationBudgetColumn,
    typedMonthly: typed.relocation,
  };
  const [currentSummaries, relocSummaries] = await Promise.all([
    summariesUnder(current.contributionProfileId),
    summariesUnder(relocation.contributionProfileId),
  ]);

  // Each scenario's spending today, by the FI projection's budget total (relocation-spending.ts).
  const currentMonthly = scenarioMonthlySpending(currentSummaries, current);
  const relocationMonthly = scenarioMonthlySpending(relocSummaries, relocation);
  if (currentMonthly === null || relocationMonthly === null)
    return { result: null, scenarios: null };
  const adjusted = resolveYearAdjustments(
    input.yearAdjustments,
    relocSummaries,
  );

  // The plan's age by year (as householdTimeline), in the latest snapshot's year, else today's
  const referenceDate = snapshotData?.snapshot.snapshotDate
    ? parseLocalDateOnly(snapshotData.snapshot.snapshotDate)
    : ctx.scope.asOf;
  const year = referenceDate.getFullYear();
  const age = ageInYearOf(primaryPerson.dateOfBirth, year);

  // Portfolio — only retirement-category accounts from latest balance snapshot
  let portfolioTotal = 0;
  if (snapshotData) {
    for (const a of snapshotData.accounts)
      if (isRetirementMoney(a.parentCategory)) portfolioTotal += a.amount;
  }

  const heldJobs = filterActiveJobs(allJobs, referenceDate);
  const { salaryMap, notes: salaryNotes } =
    await loadEffectiveSalaryProfileNoted(
      ctx.db,
      input.salaryProfileId,
      heldJobs,
      heldJobs,
    );
  const activeJobs = mergeSalaryProfileJobFields(heldJobs, salaryMap);
  const jobSalaries = activeJobs.map((j) => ({
    job: j,
    ...projectedJobPay(salaryMap, j.id, year),
    resolvedBonusOverride: null,
  }));
  const activeContributions = allContributions.filter(
    (c) =>
      activeJobs.some((j) => j.id === c.jobId) ||
      (c.jobId === null && people.some((p) => p.id === c.personId)),
  );

  // One arm's yearly contributions and match via the one summary path (aggregateContributionsByCategory);
  // `contribs` is resolveProfile's output, and the arm's profile-patched jobs set its pay schedule.
  const computeContributionTotals = (
    contribs: (ContribRowWithActiveFields & CapPassed)[],
    salaries: typeof jobSalaries,
    jobsForPeriods: Parameters<typeof aggregateContributionsByCategory>[1],
    limits: Readonly<Record<string, number>>,
  ) => {
    const r = aggregateContributionsByCategory(
      contribs.map((c) => ({
        ...c,
        accountType: c.accountType as AccountCategory,
        parentCategory: c.parentCategory ?? "Retirement",
      })),
      jobsForPeriods,
      salaries.map((js) => ({
        job: { id: js.job.id, personId: js.job.personId },
        salary: js.salary,
        bonusGross: js.bonusGross,
      })),
      limits,
    );
    return {
      annualContributions: sumBy(
        Object.values(r.contribByCategory),
        (c) => c.annual,
      ),
      employerContributions: sumBy(
        Object.values(r.employerMatchByCategory),
        (m) => m,
      ),
      incompleteAccountIds: r.incompleteAccountIds,
    };
  };

  // Each scenario's Contribution Profile (none named: the active one). A missing id resolves
  // against an empty active-fields map: zero contributions, no account value of its own.
  const capHousehold = await loadCapHousehold(
    ctx.db,
    people,
    null,
    ctx.scope.asOf,
    year,
  );
  const resolveContributionProfile = async (scenario: typeof current) => {
    const profile = await fetchContributionProfile(
      ctx.db,
      scenario.contributionProfileId,
    );
    // jobSalaries reflects the request's Salary Profile, shared by both scenarios: no Plan salary applies.
    const resolved = resolveProfile(
      profile ?? { contributionActiveFields: {} },
      activeContributions,
      activeJobs,
      jobSalaries,
      salaryMap,
    );
    const { incompleteAccountIds, ...totals } = computeContributionTotals(
      capResolvedProfile(resolved, capHousehold),
      resolved.jobSalaries,
      resolved.activeJobs,
      capHousehold.limits,
    );
    return {
      calculated: {
        ...totals,
        combinedSalary: sumBy(resolved.jobSalaries, (js) => js.salary),
      },
      shown: {
        annualContributions: roundToCents(totals.annualContributions),
        employerMatch: roundToCents(totals.employerContributions),
        combinedSalary: resolved.combinedSalary, // null: a job has no pay recorded
        incompleteAccountIds,
        notes: await readNotes(
          ctx.db,
          profile,
          activeContributions,
          activeJobs,
        ),
      },
    };
  };

  const currentContributions = await resolveContributionProfile(current);
  const relocContributions = await resolveContributionProfile(relocation);

  const profilePeople = await loadProfilePeople(ctx.db, settings);
  const profileRows = activeProfileRows(profilePeople, settings.personId);
  if (!profileRows) return { result: null, scenarios: null };
  // When the plan's withdrawals start, as the primary person's age.
  const plannedYear = await householdWithdrawalsStart(ctx.db, ctx.scope.asOf);
  const retirementAge =
    plannedYear !== null
      ? age + plannedYear - year
      : householdPersonValues(profileRows).retirementAge;
  const growth = await loadAverageGrowthRate(
    ctx.db,
    referenceDate,
    age,
    retirementAge,
  );
  if ("notConfigured" in growth)
    return { result: null, scenarios: null, ...growth };

  const raise = raiseRateFor(primaryPerson, profileRows);

  const result = calculateRelocation({
    current: {
      monthlyExpenses: currentMonthly,
      ...currentContributions.calculated,
    },
    relocation: {
      monthlyExpenses: relocationMonthly,
      ...relocContributions.calculated,
    },
    yearAdjustments: adjusted.adjustments,
    contributionOverrides: input.contributionOverrides,
    largePurchases: typed.largePurchases,
    currentAge: age,
    retirementAge,
    currentPortfolio: portfolioTotal,
    salaryGrowthRate: raise.rate,
    withdrawalRate: fi.fiRate,
    inflationRate: toNumber(settings.annualInflation),
    nominalReturnRate: growth.rate,
    asOfDate: referenceDate,
    fiSpending: fi.spending,
  });
  const notes = [...typed.notes, ...(settings.inflationHeld?.notes ?? [])];
  const warnings = [...salaryNotes, raise.note ?? [], ...notes].flat();
  result.reasons.push(...typed.reasons, ...adjusted.reasons);
  return {
    result: { ...result, warnings },
    scenarios: {
      current: {
        budgetProfiles: currentSummaries,
        contributions: currentContributions.shown,
      },
      relocation: {
        budgetProfiles: relocSummaries,
        contributions: relocContributions.shown,
      },
    },
  };
}
