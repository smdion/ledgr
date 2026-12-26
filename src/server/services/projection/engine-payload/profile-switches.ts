/**
 * "Changes by year" rows switching Contribution and/or Salary Profile from a year: the engine's
 * `ProfileSwitch` per row plus the salary override a switched Salary Profile adds. Capped at the
 * IRS limits at each later year's ages and job dates, so one row can add further switches.
 */
import type { CapRequestHousehold } from "@/lib/pure/contributions/cap-pass";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import {
  capOnYearJobs,
  lastJobStepYear,
  yearSteps,
} from "@/lib/pure/contributions/year-job-shares";
import { inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import {
  checkSalaryEntries,
  unreadableSalaryNotes,
} from "@/lib/db/stored-salary-entries";
import { getTotalCompensation } from "@/lib/pure/household/compensation";
import { projectedJobPay } from "@/lib/pure/household/projected-pay";
import { resolveProfile } from "@/server/services/contributions/profile";
import type { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import { toNumber } from "@/lib/utils/numbers";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import { switchedEntry } from "./switched-entry";
import type { AccountCategory } from "@/lib/config/account-types";
import type { ProfileSwitch } from "@/lib/pure/engine/types";
import type { RetirementData } from "./load";
import { profileSwitchFrom } from "./age-steps";
import { missingSwitchProfileWarnings } from "@/lib/pure/retirement/missing-switch-profiles";
import type { Db } from "@/lib/db";

type SalaryOverrideRow = RetirementData["salaryOverrideRows"][number];

export async function loadSwitchProfiles(
  db: Db,
  profileSwitchOverrides: readonly SalaryOverrideRow[],
  jobs: RetirementData["allJobs"],
) {
  const profileSwitchProfileIds = Array.from(
    new Set(
      profileSwitchOverrides
        .map((o) => o.contributionProfileId!)
        .filter(Boolean),
    ),
  );
  const switchProfileRows =
    profileSwitchProfileIds.length > 0
      ? await db
          .select()
          .from(schema.contributionProfiles)
          .where(
            inArray(schema.contributionProfiles.id, profileSwitchProfileIds),
          )
      : [];
  const switchProfileMap = new Map(switchProfileRows.map((p) => [p.id, p]));

  const switchSalaryProfileIds = Array.from(
    new Set(
      profileSwitchOverrides.map((o) => o.salaryProfileId!).filter(Boolean),
    ),
  );
  const switchSalaryProfileRows =
    switchSalaryProfileIds.length > 0
      ? await db
          .select()
          .from(schema.salaryProfiles)
          .where(inArray(schema.salaryProfiles.id, switchSalaryProfileIds))
      : [];
  const switchSalaryProfileMap = new Map(
    switchSalaryProfileRows.map((p) => [p.id, checkSalaryEntries(p)]),
  );

  const switchWarnings = missingSwitchProfileWarnings(
    profileSwitchOverrides,
    switchProfileMap,
    switchSalaryProfileMap,
  );
  for (const p of switchSalaryProfileMap.values())
    switchWarnings.push(...unreadableSalaryNotes(p, jobs));
  return { switchProfileMap, switchSalaryProfileMap, switchWarnings };
}

export function buildProfileSwitches<TJob extends CapJob>({
  profileSwitchOverrides,
  switchProfileMap,
  switchSalaryProfileMap,
  data,
  activeJobs,
  jobs,
  salaryProfileActiveMap,
  perPersonSettings,
  hasMultiplePeople,
  profileContribCtx,
  capHousehold,
  lastAccumulationYear,
}: {
  profileSwitchOverrides: readonly SalaryOverrideRow[];
  switchProfileMap: Awaited<
    ReturnType<typeof loadSwitchProfiles>
  >["switchProfileMap"];
  switchSalaryProfileMap: Awaited<
    ReturnType<typeof loadSwitchProfiles>
  >["switchSalaryProfileMap"];
  data: Pick<RetirementData, "contributionAccounts">;
  /** Each person's one followed job (projectionJobs), and every job. */
  activeJobs: TJob[];
  jobs: TJob[];
  salaryProfileActiveMap: SalaryProfileActiveMap;
  perPersonSettings: readonly {
    personId: number;
    salaryAnnualIncrease: string | null;
  }[];
  hasMultiplePeople: boolean;
  profileContribCtx: Parameters<typeof buildProfileContribData>[3];
  /** The household's cap context — each switch's rows are capped like the
   *  active profile's, on that profile's pay. */
  capHousehold: CapRequestHousehold;
  /** The last working year (lastWorkingYear); a switch's years run past it
   *  through its jobs' dates (lastJobStepYear). */
  lastAccumulationYear: number;
}) {
  const currentYear = capHousehold.asOf.getFullYear();
  const perPersonSalaryAdds: {
    personId: number;
    year: number;
    value: number;
  }[] = [];
  const householdSalaryAdds: {
    year: number;
    value: number;
    notes: string | undefined;
  }[] = [];
  // Every job but the what-if ones, each person's followed job first.
  const others = jobs.filter(
    (j) => !j.isSpeculative && !activeJobs.includes(j),
  );
  const everyJob = [...activeJobs, ...others];
  const retirementYear = lastAccumulationYear + 1;
  const { splitYear } = profileContribCtx;
  const split = splitYear && {
    ...splitYear,
    jobs: everyJob,
    ownEnds: true as const,
  };
  const lastStepYear = lastJobStepYear(everyJob, retirementYear, currentYear);
  const switchCtx = { ...profileContribCtx, splitYear: split };
  // The active Salary Profile's salaries (the only live source): the baseline
  // a switch's stored salary override is grown from below.
  const jobSalariesOn = (salaries: SalaryProfileActiveMap) =>
    everyJob.map((j) => ({
      ...(others.includes(j) && { ownRowsOnly: true as const }),
      job: { id: j.id, personId: j.personId },
      ...projectedJobPay(salaries, j.id, currentYear),
    }));
  const liveJobSalaries = jobSalariesOn(salaryProfileActiveMap);

  const profileSwitches: ProfileSwitch[] = [];

  /** Each person's raise rate, keyed by personId, read from `perPersonSettings`
   *  so it matches the per-person UI control exactly; each person grows by their
   *  own rate. */
  const raiseRateByPerson = new Map(
    perPersonSettings.map((ps) => [
      ps.personId,
      toNumber(ps.salaryAnnualIncrease),
    ]),
  );

  for (const override of profileSwitchOverrides) {
    const contribProfileRaw = override.contributionProfileId
      ? switchProfileMap.get(override.contributionProfileId)
      : undefined;
    const contribProfile = contribProfileRaw ?? null;
    const salaryProfile = override.salaryProfileId
      ? (switchSalaryProfileMap.get(override.salaryProfileId) ?? null)
      : null;
    if (!contribProfile && !salaryProfile) continue;

    // Salary side: the Salary Profile's values are today's dollars, grown to the
    // switch year. Only THIS row's person, via their active job's entry, is
    // injected: overrides are per (person, year); others keep their live salary.
    const switchSalaryEntriesByJob = salaryProfile?.salaries ?? {};
    const ownJob = activeJobs.find((j) => j.personId === override.personId);
    // Read loosely: the salary math needs only `salary`/bonus terms;
    // switchedEntry reads the other fields, from the live entry where null.
    const ownEntry = ownJob
      ? switchSalaryEntriesByJob[String(ownJob.id)]
      : undefined;
    // A profile entry pinning only bonus terms (no `salary`) is not a
    // salary to grow — same presence rule as before. Only the SALARY
    // field's presence decides whether this row injects anything.
    const ownBaseSalary = ownEntry?.salary;
    // The baseline this replaces is TOTAL comp (salary + bonus), so grow total
    // comp; entries may lack bonus fields here, which means no bonus, not NaN.
    const ownTotalComp =
      ownBaseSalary !== undefined
        ? getTotalCompensation(ownBaseSalary, {
            bonusPercent:
              ownEntry?.bonusPercent != null
                ? String(ownEntry.bonusPercent)
                : null,
            bonusMultiplier:
              ownEntry?.bonusMultiplier != null
                ? String(ownEntry.bonusMultiplier)
                : null,
            monthsInBonusYear: ownEntry?.monthsInBonusYear ?? null,
          })
        : undefined;
    if (salaryProfile && ownBaseSalary !== undefined) {
      const yearsFromNow = override.projectionYear - currentYear;
      // Every person is in perPersonSettings; a missing rate is warned there.
      const personRaiseRate = toNumber(
        raiseRateByPerson.get(override.personId),
      );
      const grownSalary =
        ownTotalComp! * Math.pow(1 + personRaiseRate, yearsFromNow);
      perPersonSalaryAdds.push({
        personId: override.personId,
        year: override.projectionYear,
        value: grownSalary,
      });
      // Also add to household-level overrides for single-person fallback
      if (!hasMultiplePeople) {
        householdSalaryAdds.push({
          year: override.projectionYear,
          value: grownSalary,
          notes: `Profile: ${salaryProfile.name}`,
        });
      }
    }

    // Contribution side. A salary-only switch has nothing to build here.
    if (!contribProfile) continue;

    // Percent-of-salary contributions use the SWITCHED comp for this person's jobs only.
    const switchedSalaryProfileActiveMap = new Map(salaryProfileActiveMap);
    for (const { id, personId } of everyJob) {
      if (personId !== override.personId) continue;
      const live = salaryProfileActiveMap.get(id);
      const entry = switchedEntry(switchSalaryEntriesByJob[String(id)], live);
      if (entry) switchedSalaryProfileActiveMap.set(id, entry);
    }
    const switchJobSalaries = salaryProfile
      ? jobSalariesOn(switchedSalaryProfileActiveMap)
      : liveJobSalaries;

    // Percent-of-salary contributions are computed against the switched SALARY
    // when this row also sets one.
    const resolved = resolveProfile(
      contribProfile,
      data.contributionAccounts.known,
      everyJob,
      switchJobSalaries,
      switchedSalaryProfileActiveMap,
    );

    // It runs to the next Contribution Profile switch (whoever its row is for) or `lastStepYear`,
    // past every job's dates and retirement. One in the past or this year: this year's ages.
    const nextSwitchYear = Math.min(
      ...profileSwitchOverrides
        .filter(
          (o) =>
            o.contributionProfileId &&
            switchProfileMap.has(o.contributionProfileId) &&
            o.projectionYear > override.projectionYear,
        )
        .map((o) => o.projectionYear),
    );
    const rows = resolved.activeContribs.map((c) => ({
      ...c,
      accountType: c.accountType as AccountCategory,
    }));
    const { patchedJobs, jobSalaries } = resolved;
    const steps = yearSteps(
      (taxYear) => {
        const year = { ...capHousehold, taxYear, retirementYear, split };
        return capOnYearJobs(rows, year, patchedJobs, jobSalaries);
      },
      Math.max(override.projectionYear, currentYear),
      Math.min(nextSwitchYear - 1, lastStepYear),
    );
    steps.forEach((step, i) => {
      const year = i === 0 ? override.projectionYear : step.year;
      const next = profileSwitchFrom(year, step.capped, step, switchCtx);
      // With every row left out nothing is saved: the rate for missing pay doesn't apply.
      if (step.capped.length < rows.length && !next.contributionSpecs.length)
        next.contributionRate = 0;
      profileSwitches.push(next);
    });
  }

  profileSwitches.sort((a, b) => a.year - b.year);
  return { profileSwitches, perPersonSalaryAdds, householdSalaryAdds };
}
