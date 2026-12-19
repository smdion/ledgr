import * as schema from "@/lib/db/schema";
import type { Db, DbOrTx } from "@/lib/db";
import {
  applySalaryProfileRow,
  type SalaryProfileActiveMap,
  resolveCompensation,
  thisYearBonusGross,
} from "@/lib/pure/household/compensation";
import { fetchSalaryProfile } from "@/server/data/salaries";
import { unreadableSalaryNotes } from "@/lib/db/stored-salary-entries";
import { activeProfileId } from "@/server/data/active-profile";
import { DEFAULT_BONUS_DESTINATION } from "@/lib/config/enum-values";
import { sumBy } from "@/lib/utils/math";
import {
  BLANK_SALARY_ENTRY,
  type SalaryEntry,
} from "@/lib/db/shapes/salary-entry-defaults";

/**
 * Load a Salary Profile's job-targeted active-value map (SalaryProfileActiveMap); empty when the
 * id is null/undefined or the profile doesn't exist.
 */
export async function loadAndApplySalaryProfile(
  db: DbOrTx,
  salaryProfileId: number | undefined | null,
): Promise<SalaryProfileActiveMap> {
  const profile = await fetchSalaryProfile(db, salaryProfileId);
  return applySalaryProfileRow(profile);
}

/** The Salary Profile `id` names, else the active one; loadEffectiveSalaryProfile
 *  applies it, for callers that aren't showing a profile of their own. */
export const fetchEffectiveSalaryProfile = async (
  db: DbOrTx,
  id?: number | null,
) => fetchSalaryProfile(db, id ?? (await activeProfileId(db, "salary")));

export const loadEffectiveSalaryProfile = async (
  db: DbOrTx,
  id?: number | null,
) => applySalaryProfileRow(await fetchEffectiveSalaryProfile(db, id));

export async function loadSalaryProfileDetail(
  ctx: { db: Db; scope: { asOf: Date } },
  input: { id: number },
) {
  const year = ctx.scope.asOf.getFullYear();
  const profile = await fetchSalaryProfile(ctx.db, input.id);
  if (!profile) return null;

  const salaries = profile.salaries;
  const salaryProfileActiveMap = new Map(
    Object.entries(salaries).map(([jobId, entry]) => [Number(jobId), entry]),
  );
  const [people, allJobs, allEarnings] = await Promise.all([
    ctx.db.select().from(schema.people),
    ctx.db.select().from(schema.jobs),
    ctx.db.select().from(schema.paycheckEarnings),
  ]);

  /** An entry's salary fields over the blank entry, then where its
   *  bonus goes (absent = the budget). `otherEarnings` isn't one: it
   *  comes back per line as `earningRows`. */
  const entryFields = (entry: SalaryEntry | null) => {
    const {
      bonusDestination,
      otherEarnings: _,
      ...fields
    }: Partial<SalaryEntry> = entry ?? {};
    return {
      ...BLANK_SALARY_ENTRY,
      ...fields,
      bonusDestination: bonusDestination ?? DEFAULT_BONUS_DESTINATION,
    };
  };

  /** One job's detail: the selected job's and every other's in the row's picker. */
  const jobDetail = (job: (typeof allJobs)[number]) => {
    const entry = salaries[String(job.id)] ?? null;
    const comp = resolveCompensation(salaryProfileActiveMap, job.id, year);
    const bonusOverride = comp && comp.bonusOverride;
    return {
      id: job.id,
      employerName: job.employerName,
      startDate: job.startDate,
      endDate: job.endDate,
      /** Whether this profile has a complete entry for this job (none: no pay recorded). */
      hasEntry: entry !== null,
      /** The entry's fields, or BLANK_SALARY_ENTRY's as an editor starting point only. */
      ...entryFields(entry),
      bonusOverride, // this year's set bonus, else null
      /** This job's other-pay lines with their per-check amount in this
       *  profile (0 when it sets none) — same as the Paycheck page. */
      earningRows: allEarnings
        .filter((e) => e.jobId === job.id)
        .map((e) => ({
          ...e,
          amount: entry?.otherEarnings?.[String(e.id)] ?? 0,
        })),
      /** Its salary and this year's bonus (the set one if any), null with no entry. */
      effectiveSalary: comp && comp.salary,
      estimatedBonus:
        comp && thisYearBonusGross(comp.salary, comp.terms, bonusOverride),
      /** The formula's bonus, ignoring this year's actual. */
      formulaBonus: comp && comp.bonus,
    };
  };

  const salaryDetails = people.map((person) => {
    const personJobs = allJobs
      .filter((j) => j.personId === person.id)
      .sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
    const jobOptions = personJobs.map(jobDetail);
    // Target the job that already has an entry in this profile, else the person's
    // current active job; speculative jobs (endDate null too) are never the default.
    const withEntry = jobOptions.find(
      (jo, i) => !personJobs[i]!.isSpeculative && jo.hasEntry,
    );
    const activeOption = jobOptions.find(
      (jo, i) => !personJobs[i]!.isSpeculative && jo.endDate === null,
    );
    const selected = withEntry ?? activeOption ?? null;
    return {
      personId: person.id,
      personName: person.name,
      /** The job this row targets — the real identity of an entry, not
       *  personId. Null when this person has no jobs at all yet. */
      jobId: selected?.id ?? null,
      /** This person's full job history, with resolved values
       *  precomputed for each — the row's job picker. */
      jobOptions,
      employerName: selected?.employerName ?? null,
      hasEntry: selected?.hasEntry ?? false,
      ...entryFields(selected ? (salaries[String(selected.id)] ?? null) : null),
      bonusOverride: selected?.bonusOverride ?? null,
      earningRows: selected?.earningRows ?? [],
      /** What this profile actually produces for this person. */
      effectiveSalary: selected?.effectiveSalary ?? null,
      estimatedBonus: selected?.estimatedBonus ?? null,
      formulaBonus: selected?.formulaBonus ?? null,
    };
  });

  /** The pay this profile has, salary + bonus; null when it has none. */
  const paid = salaryDetails.flatMap(({ effectiveSalary, estimatedBonus }) =>
    effectiveSalary === null || estimatedBonus === null
      ? []
      : [effectiveSalary + estimatedBonus],
  );
  const combinedIncome = paid.length > 0 ? sumBy(paid, (pay) => pay) : null;

  return {
    ...profile,
    unreadable: undefined,
    salaries,
    notes: unreadableSalaryNotes(profile, allJobs),
    createdAt: profile.createdAt.toISOString(),
    salaryDetails,
    combinedIncome,
  };
}
