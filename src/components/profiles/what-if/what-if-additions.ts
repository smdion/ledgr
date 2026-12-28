import type { AccountCategory } from "@/lib/config/account-types";

/** A row "Make real" has added, held by its draft until the draft's amount is saved too. */
export type StoredRow = { id: number; name: string };

/** What every hand-added hypothetical row has. */
type Addition = {
  /** Client-only key (negative, never a real DB id) for list identity and removal. */
  localId: number;
  personId: number;
  /** Set: the row owns every field but the amount and its method. */
  stored?: StoredRow;
};

/** A hand-added hypothetical deduction. */
export type DeductionAddition = Addition & {
  name: string;
  amountPerPeriod: number;
  isPretax: boolean;
  ficaExempt: boolean;
};

/** A hand-added hypothetical contribution account. */
export type ContributionAddition = Addition & {
  accountType: AccountCategory;
  contributionMethod: "percent_of_salary" | "fixed_annual";
  contributionValue: string;
};
