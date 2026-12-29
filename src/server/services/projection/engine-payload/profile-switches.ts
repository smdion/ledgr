/**
 * "Changes by year" rows switching Contribution and/or Salary Profile from a year: the engine's
 * `ProfileSwitch` per row plus the salary override a switched Salary Profile adds. Capped at the
 * IRS limits at each later year's ages and job dates, so one row can add further switches.
 */
import type { CapRequestHousehold } from "@/lib/pure/contributions/cap-pass";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import { lastJobStepYear } from "@/lib/pure/contributions/year-job-shares";
import { inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import {
  checkSalaryEntries,
  unreadableSalaryNotes,
} from "@/lib/db/stored-salary-entries";
import { projectedJobPay } from "@/lib/pure/household/projected-pay";
import { resolveProfile } from "@/server/services/contributions/profile";
import type { buildProfileContribData } from "@/lib/pure/contributions/profile-contrib-data";
import { toNumberOrNull } from "@/lib/utils/numbers";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import { switchedEntry } from "./switched-entry";
import type { AccountCategory } from "@/lib/config/account-types";
import type { PayInput } from "@/lib/pure/engine";
import type { ProfileSwitch } from "@/lib/pure/engine/types";
import { payRateSteps } from "@/lib/pure/household/job-pay";
import type { RetirementData } from "./load";
import { type ProfileStepsHousehold, profileYearSteps } from "./age-steps";
import { planJobsOn } from "./pay";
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
  planned,
  payInput,
  salaryProfileActiveMap,
  perPersonSettings,
  inflationRate,
  hasMultiplePeople,
  profileContribCtx,
  capHousehold,
}: {
  profileSwitchOverrides: readonly SalaryOverrideRow[];
  switchProfileMap: Awaited<
    ReturnType<typeof loadSwitchProfiles>
  >["switchProfileMap"];
  switchSalaryProfileMap: Awaited<
    ReturnType<typeof loadSwitchProfiles>
  >["switchSalaryProfileMap"];
  data: Pick<RetirementData, "contributionAccounts" | "salaryOverrideRows">;
  /** The plan's jobs (plannedJobs), and what each year's pay reads of the plan. */
  planned: TJob[];
  payInput: PayInput;
  salaryProfileActiveMap: SalaryProfileActiveMap;
  perPersonSettings: readonly {
    personId: number;
    salaryAnnualIncrease: string | null;
  }[];
  /** The plan's inflation rate: the raise of a person with none typed. */
  inflationRate: number;
  hasMultiplePeople: boolean;
  profileContribCtx: Parameters<typeof buildProfileContribData>[3];
  /** The household's cap context — each switch's rows are capped like the
   *  active profile's, on that profile's pay. */
  capHousehold: CapRequestHousehold & Pick<ProfileStepsHousehold, "ended">;
}) {
  const { salaryOverrideRows } = data;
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
  const lastStepYear = lastJobStepYear(
    planned,
    payInput.retirementYear,
    currentYear,
  );
  const jobsOn = (jobs: readonly TJob[], salaries: SalaryProfileActiveMap) =>
    planJobsOn(jobs, salaries, currentYear, new Map());

  const profileSwitches: ProfileSwitch[] = [];

  /** Each person's raise rate, keyed by personId, read from `perPersonSettings`
   *  so it matches the per-person UI control exactly; each person grows by their
   *  own rate, or the plan's inflation with none typed. The switched pay is worked out here, once,
   *  so in a Simulation trial it reaches the switch, and each later change of jobs, at the plan's
   *  rate, and follows the trial's from there. */
  const raiseRateByPerson = new Map(
    perPersonSettings.map((ps) => [
      ps.personId,
      toNumberOrNull(ps.salaryAnnualIncrease) ?? inflationRate,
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
    // switch year. Only THIS row's person, via their jobs' entries, is
    // injected: overrides are per (person, year); others keep their live salary.
    const switchSalaryEntriesByJob = salaryProfile?.salaries ?? {};
    const ownJobs = planned.filter((j) => j.personId === override.personId);
    const personRaiseRate =
      raiseRateByPerson.get(override.personId) ?? inflationRate;
    const nextSalaryYear = Math.min(
      ...salaryOverrideRows
        .filter(
          (o) =>
            o.personId === override.personId &&
            (o.salaryProfileId || !o.contributionProfileId) &&
            o.projectionYear > override.projectionYear,
        )
        .map((o) => o.projectionYear),
    );
    // This person's jobs at the switched pay; one the profile gives no salary keeps its live pay.
    const switchedSalaryProfileActiveMap = new Map(salaryProfileActiveMap);
    for (const { id } of ownJobs) {
      const live = salaryProfileActiveMap.get(id);
      const entry = switchedEntry(switchSalaryEntriesByJob[String(id)], live);
      if (entry) switchedSalaryProfileActiveMap.set(id, entry);
    }
    // A switch dated before this year changes no pay.
    const switchedPay =
      override.projectionYear < currentYear
        ? []
        : payRateSteps(
            jobsOn(ownJobs, switchedSalaryProfileActiveMap),
            ownJobs.map(({ id }) => String(id) in switchSalaryEntriesByJob),
            {
              asOf: payInput.asOfDate,
              retirementYear: payInput.retirementYear,
              workMonths:
                payInput.retirementYearWorkMonths?.[override.personId],
            },
            {
              from: override.projectionYear,
              through: Math.min(nextSalaryYear - 1, lastStepYear),
            },
          );
    for (const { year, pay } of switchedPay) {
      const value = pay * Math.pow(1 + personRaiseRate, year - currentYear);
      perPersonSalaryAdds.push({ personId: override.personId, year, value });
      // Also add to household-level overrides for single-person fallback
      if (!hasMultiplePeople)
        householdSalaryAdds.push({
          year,
          value,
          notes: `Profile: ${salaryProfile?.name}`,
        });
    }

    // Contribution side. A salary-only switch has nothing to build here.
    if (!contribProfile) continue;

    // Percent-of-salary contributions are computed against the switched SALARY
    // when this row also sets one.
    const resolved = resolveProfile(
      contribProfile,
      data.contributionAccounts.known,
      planned,
      planned.map((j) => ({
        job: { id: j.id, personId: j.personId },
        ...projectedJobPay(switchedSalaryProfileActiveMap, j.id, currentYear),
      })),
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
    const [first, ...later] = profileYearSteps(
      rows,
      { jobs: resolved.patchedJobs, pays: resolved.jobSalaries },
      { ...capHousehold, split: profileContribCtx.splitYear },
      { ...payInput, jobs: jobsOn(planned, switchedSalaryProfileActiveMap) },
      {
        from: Math.max(override.projectionYear, currentYear),
        through: Math.min(nextSwitchYear - 1, lastStepYear),
      },
      profileContribCtx,
    );
    profileSwitches.push(
      { ...first!, year: override.projectionYear },
      ...later,
    );
  }

  profileSwitches.sort((a, b) => a.year - b.year);
  return { profileSwitches, perPersonSalaryAdds, householdSalaryAdds };
}
