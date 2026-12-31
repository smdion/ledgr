/** The Salary Profile a page computes on, with the notes naming the pay it has none for. */
import type { DbOrTx } from "@/lib/db";
import { applySalaryProfileRow } from "@/lib/pure/household/compensation";
import {
  NO_SALARY_PROFILE_NOTE,
  noPayRecordedNote,
} from "@/lib/config/pay-refusals";
import { readSalaryProfile } from "@/server/services/profiles/salary-profile";

type NamedJob = { id: number; employerName: string };

type SalaryProfile = Awaited<ReturnType<typeof readSalaryProfile>>;

/** The page needs a job's pay, and no Salary Profile is active to say what it is. */
const lacksSalaryProfile = (
  profile: SalaryProfile,
  needed: readonly NamedJob[],
): boolean => profile === null && needed.length > 0;

/** A read profile's note for each job in `counted`, whose pay the page counts, that has no entry.
 *  One note for all when there is no profile and `needed`, the jobs whose pay the page reads at
 *  all, has any. */
export function salaryProfileNotes(
  profile: SalaryProfile,
  counted: readonly NamedJob[],
  needed = counted,
): string[] {
  if (lacksSalaryProfile(profile, needed)) return [NO_SALARY_PROFILE_NOTE];
  if (!profile) return [];
  const salaryMap = applySalaryProfileRow(profile);
  return counted
    .filter((job) => !salaryMap.has(job.id))
    .map((job) => noPayRecordedNote(job.employerName, profile.name));
}

/** loadEffectiveSalaryProfile's map, with the profile's notes (`salaryProfileNotes`) and whether
 *  one is lacking (`lacksSalaryProfile`). */
export async function loadEffectiveSalaryProfileNoted(
  db: DbOrTx,
  salaryProfileId: number | null | undefined,
  counted: readonly NamedJob[],
  needed = counted,
) {
  const profile = await readSalaryProfile(db, salaryProfileId);
  return {
    salaryMap: applySalaryProfileRow(profile),
    notes: salaryProfileNotes(profile, counted, needed),
    lacksProfile: lacksSalaryProfile(profile, needed),
  };
}
