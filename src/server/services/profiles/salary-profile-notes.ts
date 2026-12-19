/** The Salary Profile a page computes on, with the notes naming the pay it has none for. */
import { TRPCError } from "@trpc/server";
import type { DbOrTx } from "@/lib/db";
import { applySalaryProfileRow } from "@/lib/pure/household/compensation";
import {
  salaryUnreadable,
  unreadableSalaryNotes,
} from "@/lib/db/stored-salary-entries";
import { noPayRecordedNote } from "@/lib/config/display-labels/pay";
import { fetchEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";

type NamedJob = { id: number; employerName: string };

/** loadEffectiveSalaryProfile's map for a save that records what it reads:
 *  refused, naming each, while an entry of a job in `jobs` can't be read. */
export async function loadReadableSalaryProfile(
  db: DbOrTx,
  salaryProfileId: number | null | undefined,
  jobs: readonly NamedJob[],
) {
  const profile = await fetchEffectiveSalaryProfile(db, salaryProfileId);
  const notes = profile ? unreadableSalaryNotes(profile, jobs) : [];
  if (notes.length > 0)
    throw new TRPCError({ code: "BAD_REQUEST", message: notes.join(" ") });
  return applySalaryProfileRow(profile);
}

/** A read profile's notes: each entry of a job in `jobs` the read left out, and each job in
 *  `counted`, whose pay the page counts, that has no entry. */
export function salaryProfileNotes(
  profile: Awaited<ReturnType<typeof fetchEffectiveSalaryProfile>>,
  jobs: readonly NamedJob[],
  counted: readonly NamedJob[],
): string[] {
  const salaryMap = applySalaryProfileRow(profile);
  const missing = counted.filter(
    (job) =>
      !salaryMap.has(job.id) &&
      !(profile && salaryUnreadable(profile.unreadable, job.id)),
  );
  return [
    ...(profile ? unreadableSalaryNotes(profile, jobs) : []),
    ...missing.map((job) =>
      noPayRecordedNote(job.employerName, profile?.name ?? null),
    ),
  ];
}

/** loadEffectiveSalaryProfile's map, with the profile's notes (`salaryProfileNotes`). */
export async function loadEffectiveSalaryProfileNoted(
  db: DbOrTx,
  salaryProfileId: number | null | undefined,
  jobs: readonly NamedJob[],
  counted: readonly NamedJob[],
) {
  const profile = await fetchEffectiveSalaryProfile(db, salaryProfileId);
  return {
    salaryMap: applySalaryProfileRow(profile),
    notes: salaryProfileNotes(profile, jobs, counted),
  };
}
