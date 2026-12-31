/** What the bridge's SQL drops because nothing reads it any more. Its SQL drops it, not a
 *  converter, so a restore strips it from an older backup. */
import { isRow } from "./converter-rows";

export const DROP_UNREAD_TAG = "0023_v0128_drop_unread";

/** The tables the tag's SQL drops. */
export const DROPPED_UNREAD_TABLES: readonly string[] = [
  "brokerage_planned_transactions",
  "budget_income_adjustments",
  "fpl_by_household",
  "glide_path_allocations",
  "mc_user_presets",
];

/** The columns the tag's SQL drops, by table. */
const DROPPED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  contribution_accounts: ["allocation_priority"],
  mortgage_extra_payments: ["is_actual"],
  people: ["spouse_person_id"],
  performance_accounts: ["allow_penalized_withdrawals"],
  retirement_profiles: ["growth"],
  retirement_settings: [
    "return_after_retirement",
    "gross_up_for_taxes",
    "roth_bracket_overlay",
    "discretionary_withdrawal_order",
    "qcd_maximize",
    "rmd_smoothing_enabled",
    "rmd_smoothing_max_bracket_target",
    "gap_year_draws",
    "enable_aca_awareness",
    "household_size",
    "distribution_tax_rate_hsa",
  ],
};

/** Restore, after every converter has read them: an older backup loses what the tag drops. */
export function dropV0128(tables: Record<string, unknown[]>): void {
  for (const [table, columns] of Object.entries(DROPPED_COLUMNS))
    for (const row of (tables[table] ?? []).filter(isRow))
      for (const column of columns) delete row[column];
  for (const table of DROPPED_UNREAD_TABLES) delete tables[table];
}
