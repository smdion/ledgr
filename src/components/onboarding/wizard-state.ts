/** The first-run wizard's drafts and its step list. */

export interface PersonDraft {
  name: string;
  dateOfBirth: string;
  isPrimaryUser: boolean;
}

export interface JobDraft {
  personIndex: number;
  employerName: string;
  annualSalary: string;
  payPeriod: "weekly" | "biweekly" | "semimonthly" | "monthly";
}

/** The drafts without the person at `index`: their jobs go with them, everyone else's jobs still
 *  name their own person, and someone left is primary. */
export function withoutPerson(
  { people, jobs }: { people: PersonDraft[]; jobs: JobDraft[] },
  index: number,
): { people: PersonDraft[]; jobs: JobDraft[] } {
  const left = people.filter((_, i) => i !== index);
  if (left.length > 0 && !left.some((p) => p.isPrimaryUser))
    left[0] = { ...left[0]!, isPrimaryUser: true };
  return {
    people: left,
    jobs: jobs
      .filter((job) => job.personIndex !== index)
      .map((job) =>
        job.personIndex > index
          ? { ...job, personIndex: job.personIndex - 1 }
          : job,
      ),
  };
}

export interface AdminDraft {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

/** What the first answer needs, then the answer. Admin comes before the household and only while
 *  the server says one is needed (signed in through Authentik, no local admin). Until that admin
 *  or a person exists, anyone who reaches /login can create the first admin, so asking later
 *  would leave it open longer; once a person exists the server refuses the step. */
export const STEPS = [
  "Welcome",
  "Admin",
  "People",
  "Income",
  "Retiring",
  "Answer",
] as const;

export type Step = (typeof STEPS)[number];
