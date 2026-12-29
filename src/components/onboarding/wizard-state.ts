/** The first-run wizard's drafts and its step list. */
import type {
  AccountBalanceDraft,
  AccountOwners,
} from "@/components/accounts/account-balance-draft";

/** Setup's one savings account. A blank balance is "not entered" and sends nothing, whatever else
 *  is filled in. */
export type SavingsDraft = AccountBalanceDraft;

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

/** The people an account can belong to, by their place in the list: nobody has an id yet. */
export const ownersOf = (people: readonly PersonDraft[]): AccountOwners =>
  people.map(({ name }, id) => ({ id, name }));

/** The drafts that name people by their place in the list. */
type PeopleDrafts = {
  people: PersonDraft[];
  jobs: JobDraft[];
  savings: SavingsDraft;
};

/** The savings with the person at `index` gone: nobody's when it was theirs, so setup asks again. */
function savingsWithout(savings: SavingsDraft, index: number): SavingsDraft {
  const { owner } = savings;
  if (owner === index) return { ...savings, owner: null };
  return typeof owner === "number" && owner > index
    ? { ...savings, owner: owner - 1 }
    : savings;
}

/** The drafts without the person at `index`: their jobs go with them, everyone else's jobs still
 *  name their own person, and someone left is primary. */
export function withoutPerson(
  { people, jobs, savings }: PeopleDrafts,
  index: number,
): PeopleDrafts {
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
    savings: savingsWithout(savings, index),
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
  "Savings",
  "Retiring",
  "Answer",
] as const;

export type Step = (typeof STEPS)[number];
