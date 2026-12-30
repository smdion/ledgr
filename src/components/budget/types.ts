import type { RouterOutputs } from "@/lib/trpc";
import type { ContributionResolutionStatus } from "@/lib/config/contribution-resolution-labels";
import type { CountsAs } from "@/lib/config/enum-values";

export type RawItem = {
  id: number;
  category: string;
  subcategory: string;
  amounts: number[];
  /** Linked contribution account's monthly amount for the SELECTED column
   *  (displayed instead of DB amounts). Prefer contribAmounts when rendering
   *  a specific column. */
  contribAmount?: number | null;
  /** Per-column linked contribution amounts — index i is column i, all
   *  from the active Contribution/Salary profiles. Null when unlinked. */
  contribAmounts?: number[] | null;
  isEssential: boolean;
  /** What the line counts as on the Dashboard; null until somebody sorts it. */
  countsAs: CountsAs | null;
  /** Linked budget API category ID (YNAB UUID, etc.) */
  apiCategoryId?: string | null;
  /** Linked budget API category display name */
  apiCategoryName?: string | null;
  /** Sync direction for linked items */
  apiSyncDirection?: "pull" | "push" | "both" | null;
  /** Linked contribution account ID */
  contributionAccountId?: number | null;
  /** Per-column reason a linked item's amount is $0 — see
   *  ContributionResolutionStatus. Null when unlinked. Index i is column i. */
  contribStatus?: ContributionResolutionStatus[] | null;
};

export type {
  PayrollBreakdown,
  ColumnResult,
  SinkingFundLine,
} from "@/lib/pure/budget/summary-rows.types";

/** A single profile row from `trpc.budget.listProfileChoices`. */
export type BudgetProfileListEntry =
  RouterOutputs["budget"]["listProfileChoices"][number];
