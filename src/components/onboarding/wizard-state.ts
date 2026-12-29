/** The first-run wizard's drafts and its step list. */
import {
  accountProblem,
  NO_ACCOUNT,
  typedAccountOf,
  type AccountBalanceDraft,
  type AccountOwners,
} from "@/components/accounts/account-balance-draft";
import { sameTypedPart } from "@/lib/pure/accounts/typed-account";

/** Setup's savings accounts. A blank balance in `typing` is "not entered" and sends nothing,
 *  whatever else is filled in. */
export type SavingsDraft = {
  /** In the list: each names a whole account. */
  added: AccountBalanceDraft[];
  /** In the fields, not in the list yet. */
  typing: AccountBalanceDraft;
};

export const NO_SAVINGS: SavingsDraft = { added: [], typing: NO_ACCOUNT };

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

/** The accounts in the list, as setup's save sends them. */
export const savingsAnswers = (
  { added }: SavingsDraft,
  people: readonly PersonDraft[],
) =>
  added.flatMap((draft) => {
    const account = typedAccountOf(draft, ownersOf(people));
    if (!account) return [];
    const { accountType, taxType, institution, owner, balance } = account;
    return [{ accountType, taxType, institution, ownerIndex: owner, balance }];
  });

/** Moves the account in the fields to the list, or says in words what it still needs. */
export function addTypedAccount(
  savings: SavingsDraft,
  people: readonly PersonDraft[],
): { savings: SavingsDraft } | { problem: string } {
  const problem = accountProblem(savings.typing, ownersOf(people), {
    withCategory: false,
  });
  if (problem) return { problem };
  const typed: AccountBalanceDraft = {
    ...savings.typing,
    // Kept with the account: someone added to the household later doesn't make it theirs.
    owner: people.length === 1 ? 0 : savings.typing.owner,
  };
  const added = [...savings.added, typed];
  const parts = savingsAnswers({ ...savings, added }, people).map(
    ({ ownerIndex, ...part }) => ({ ...part, ownerPersonId: ownerIndex }),
  );
  const last = parts.at(-1)!;
  if (parts.slice(0, -1).some((part) => sameTypedPart(part, last)))
    return {
      problem:
        "This account is already in the list. To change its balance, remove it and add it again. If you have two like it, enter them as one total.",
    };
  return { savings: { added, typing: NO_ACCOUNT } };
}

/** The drafts that name people by their place in the list. */
type PeopleDrafts = {
  people: PersonDraft[];
  jobs: JobDraft[];
  savings: SavingsDraft;
};

/** An account with the person at `index` gone: nobody's when it was theirs. */
function accountWithout(
  account: AccountBalanceDraft,
  index: number,
): AccountBalanceDraft {
  const { owner } = account;
  if (owner === index) return { ...account, owner: null };
  return typeof owner === "number" && owner > index
    ? { ...account, owner: owner - 1 }
    : account;
}

/** The drafts without the person at `index`: their jobs and accounts go with them, everyone else's
 *  still name their own person, and someone left is primary. The account in the fields stays, and
 *  setup asks again whose it is. */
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
    savings: {
      added: savings.added
        .filter(({ owner }) => owner !== index)
        .map((account) => accountWithout(account, index)),
      typing: accountWithout(savings.typing, index),
    },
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
