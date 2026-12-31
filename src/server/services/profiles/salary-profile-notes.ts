/** The Salary Profile a page computes on, with the notes naming the pay it has none for. */
import type { DbOrTx } from "@/lib/db";
import { applySalaryProfileRow } from "@/lib/pure/household/compensation";
import {
  salaryUnreadable,
  unreadableSalaryNotes,
} from "@/lib/db/stored-salary-entries";
import {
  NO_SALARY_PROFILE_NOTE,
  noPayRecordedNote,
} from "@/lib/config/pay-refusals";
import { fetchEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";

type NamedJob = { id: number; employerName: string };

type SalaryProfile = Awaited<ReturnType<typeof fetchEffectiveSalaryProfile>>;

/** The page needs a job's pay, and no Salary Profile is active to say what it is. */
const lacksSalaryProfile = (
  profile: SalaryProfile,
  needed: readonly NamedJob[],
): boolean => profile === null && needed.length > 0;

/** A read profile's notes: each entry of a job in `jobs` the read left out, and each job in
 *  `counted`, whose pay the page counts, that has no entry. One note for all when there is no
 *  profile and `needed`, the jobs whose pay the page reads at all, has any. */
export function salaryProfileNotes(
  profile: SalaryProfile,
  jobs: readonly NamedJob[],
  counted: readonly NamedJob[],
  needed = counted,
): string[] {
  if (lacksSalaryProfile(profile, needed)) return [NO_SALARY_PROFILE_NOTE];
  if (!profile) return [];
  const salaryMap = applySalaryProfileRow(profile);
  const missing = counted.filter(
    (job) =>
      !salaryMap.has(job.id) && !salaryUnreadable(profile.unreadable, job.id),
  );
  return [
    ...unreadableSalaryNotes(profile, jobs),
    ...missing.map((job) => noPayRecordedNote(job.employerName, profile.name)),
  ];
}

/** loadEffectiveSalaryProfile's map, with the profile's notes (`salaryProfileNotes`) and whether
 *  one is lacking (`lacksSalaryProfile`). */
export async function loadEffectiveSalaryProfileNoted(
  db: DbOrTx,
  salaryProfileId: number | null | undefined,
  jobs: readonly NamedJob[],
  counted: readonly NamedJob[],
  needed = counted,
) {
  const profile = await fetchEffectiveSalaryProfile(db, salaryProfileId);
  return {
    salaryMap: applySalaryProfileRow(profile),
    notes: salaryProfileNotes(profile, jobs, counted, needed),
    lacksProfile: lacksSalaryProfile(profile, needed),
  };
}
