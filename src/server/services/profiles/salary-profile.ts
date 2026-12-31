import * as schema from "@/lib/db/schema";
import type { Db, DbOrTx } from "@/lib/db";
import {
  applySalaryProfileRow,
  resolveCompensation,
  thisYearBonusGross,
} from "@/lib/pure/household/compensation";
import { plannedJobs, todaysJobs } from "@/lib/pure/household/profiles";
import { getAllPeople } from "@/server/data/people";
import { fetchSalaryProfile } from "@/server/data/salaries";
import { unreadableSalaryNotes } from "@/lib/db/stored-salary-entries";
import { activeProfileId } from "@/server/data/active-profile";
import { salaryProblems } from "@/server/services/stored-values/profile-problems";
import { refuseStoredProblems } from "@/server/services/stored-values/refusal";
import { DEFAULT_BONUS_DESTINATION } from "@/lib/config/enum-values";
import { sumBy } from "@/lib/utils/math";
import {
  BLANK_SALARY_ENTRY,
  type SalaryEntry,
} from "@/lib/db/shapes/salary-entry-defaults";

/** The Salary Profile `id` names, else the active one, with any entry that can't be read left out:
 *  for the editors and the checks on a save, which have to run with one in place. */
export const fetchEffectiveSalaryProfile = async (
  db: DbOrTx,
  id?: number | null,
) => fetchSalaryProfile(db, id ?? (await activeProfileId(db, "salary")));

/** That profile for a page that computes on it: an entry that can't be read stops it. */
export async function readSalaryProfile(db: DbOrTx, id?: number | null) {
  const profile = await fetchEffectiveSalaryProfile(db, id);
  refuseStoredProblems(await salaryProblems(db, profile));
  return profile;
}

/** Its pay by job (`readSalaryProfile`). */
export const loadEffectiveSalaryProfile = async (
  db: DbOrTx,
  id?: number | null,
) => applySalaryProfileRow(await readSalaryProfile(db, id));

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
  const earnings = schema.paycheckEarnings;
  const [people, allJobs, allEarnings] = await Promise.all([
    getAllPeople(ctx.db),
    ctx.db.select().from(schema.jobs),
    ctx.db.select().from(earnings).orderBy(earnings.id),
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
      firstCheckEarlyYear: job.firstCheckEarlyYear,
      firstCheckOnTimeYear: job.firstCheckOnTimeYear,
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
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id);
    const jobOptions = personJobs.map(jobDetail);
    // The current job, else the next to start, as Paycheck reads them; with neither, none: an
    // ended job is picked from the list. A speculative job is never the default.
    const { asOf } = ctx.scope;
    const target = todaysJobs(plannedJobs(personJobs, asOf), asOf)[0];
    const selected = jobOptions.find((jo) => jo.id === target?.id) ?? null;
    return {
      personId: person.id,
      personName: person.name,
      /** The job this row targets: an entry's real identity. Null with no job picked. */
      jobId: selected?.id ?? null,
      /** Every job of theirs with its resolved values: the row's job picker. */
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
