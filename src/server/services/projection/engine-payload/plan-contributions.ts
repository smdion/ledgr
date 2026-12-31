/**
 * The engine payload's third step: what the household puts in, this year and each later one, on the
 * active Contribution Profile and on every profile a "Changes by year" row switches to.
 */
import { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import { capContributions } from "@/lib/pure/contributions/cap-contributions";
import { heldInYear } from "@/lib/pure/contributions/job-in-year";
import { isCountedRow } from "@/lib/pure/contributions/row-pay";
import { lastJobStepYear } from "@/lib/pure/contributions/year-job-shares";
import { todaysPayByYear } from "@/lib/pure/engine";
import { toNumber } from "@/lib/utils/numbers";
import type { Db } from "@/lib/db";
import type { Reads } from "@/server/data/request-scope";
import { contributionProfileNotes } from "@/server/services/contributions/active-field-notes";
import { loadKnownYear } from "@/server/services/contributions/known-year";
import { profileYearSteps, rowPayOf } from "./age-steps";
import type { applyProfiles, RetirementData } from "./load";
import type { PeopleAndPay } from "./people-and-pay";
import type { PlanProfile } from "./plan-profile";
import {
  buildProfileSwitches,
  loadSwitchProfiles,
  withAccountCategory,
} from "./profile-switches";

type ContributionRows = Awaited<
  ReturnType<typeof applyProfiles>
>["allContribs"];

/** Each performance account's own data, as every profile's rows read it. */
const accountMaps = (accounts: RetirementData["perfAccounts"]) => ({
  categoryByAccountId: new Map(accounts.map((a) => [a.id, a.parentCategory])),
  retirementBehaviorByAccountId: new Map(
    accounts.map((a) => [a.id, a.retirementBehavior]),
  ),
  contributionScalingByAccountId: new Map(
    accounts.map((a) => [a.id, a.contributionScaling]),
  ),
});

export async function planContributions(
  db: Db,
  data: RetirementData,
  profile: PlanProfile,
  household: PeopleAndPay,
  rows: ContributionRows,
  on: { irsLimitGrowthRate: number; reads: Reads },
) {
  const { asOfDate, currentYear } = profile;
  const { planned, activeJobs, jobSalaries, endedThisYear, payInput, years } =
    household;
  const { people } = data;

  // What is known is today's: a plan on a picked, older snapshot reads its own on the checks paid.
  const known =
    data.readUnder.snapshotId === undefined
      ? await loadKnownYear(db, asOfDate, on.reads, profile.hasYearEnded)
      : undefined;
  const capped = capContributions(
    profile.taxYear.irsLimitYears,
    on.irsLimitGrowthRate,
    people,
    profile.thisYearFiling,
    asOfDate,
    rows,
    activeJobs,
    { jobSalaries, endedThisYear },
    known,
  );
  const { capHousehold } = capped;

  // For the active profile and every profile switched to.
  const rowsContext = {
    ...accountMaps(data.perfAccounts),
    personNameById: new Map(people.map((person) => [person.id, person.name])),
    splitYear: years.splitYear,
    limits: capHousehold.limits,
  };
  const contributionData = buildProfileContribData(
    capped.activeContribs,
    activeJobs,
    jobSalaries,
    rowsContext,
    rowPayOf(todaysPayByYear(payInput)(currentYear)),
  );

  const { profileSwitchOverrides, salaryProfileActiveMap } = household;
  const { switchProfileMap, switchSalaryProfileMap, switchWarnings } =
    await loadSwitchProfiles(db, profileSwitchOverrides, data.allJobs);
  const { profileSwitches: typedSwitches, perPersonSalaryAdds } =
    buildProfileSwitches({
      profileSwitchOverrides,
      switchProfileMap,
      switchSalaryProfileMap,
      salaryOverrideRows: profile.salaryOverrideRows,
      contributionAccounts: data.contributionAccounts,
      planned,
      payInput,
      salaryProfileActiveMap,
      perPersonSettings: household.perPersonSettings,
      inflationRate: toNumber(profile.settings.annualInflation),
      rowsContext,
      capHousehold: {
        ...capHousehold,
        asOf: asOfDate,
        ended: { pay: [], rows: [], known },
      },
    });
  // The active profile on each year's jobs, capped at its ages, until the first switch: step 0 is
  // year 0; a later year that differs (a job's start or end, ages 50, 60–63, 64) switches.
  const firstSwitchYear = Math.min(
    ...profileSwitchOverrides
      .filter(
        (row) =>
          row.contributionProfileId &&
          switchProfileMap.has(row.contributionProfileId),
      )
      .map((row) => row.projectionYear),
  );
  const endedJobIds = new Set(endedThisYear.map((ended) => ended.job.id));
  const activeAgeSteps = profileYearSteps(
    rows
      .filter((row) => isCountedRow(row, planned, people))
      .map(withAccountCategory),
    { jobs: planned, pays: household.plannedSalaries },
    {
      ...capHousehold,
      asOf: asOfDate,
      split: years.splitYear,
      ended: {
        pay: endedThisYear,
        rows: rows.filter((row) => row.jobId && endedJobIds.has(row.jobId)),
        known,
      },
    },
    payInput,
    {
      from: currentYear,
      through: Math.min(
        firstSwitchYear - 1,
        lastJobStepYear(planned, payInput.withdrawalsStartYear, currentYear),
      ),
    },
    rowsContext,
  );
  // Year 0 runs on this year's rows, today's jobs', unless another job starts in it.
  const startsInYear0 = planned.some(
    (job) => !activeJobs.includes(job) && heldInYear(job, currentYear),
  );
  const profileSwitches = [
    ...typedSwitches,
    ...(startsInYear0 && firstSwitchYear > currentYear
      ? activeAgeSteps
      : activeAgeSteps.slice(1)),
  ].sort((a, b) => a.year - b.year);

  return {
    /** This year's rows, held to the IRS limits, and their totals. */
    capped,
    contributionData,
    /** The active profile's later age steps (also in profileSwitches). */
    activeAgeSteps,
    profileSwitches,
    /** The pay each Salary Profile switched to sets, by person and year. */
    perPersonSalaryAdds,
    notes: [
      ...switchWarnings,
      ...contributionProfileNotes(data, switchProfileMap),
    ],
  };
}
