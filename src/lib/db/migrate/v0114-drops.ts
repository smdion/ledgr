/** What the tags after the squashed baseline drop, on restore: their SQL drops it, not a
 *  converter, so a restore strips it from an older backup. */
import { isRow } from "./converter-rows";

/** The table the tags' SQL drops. The restore ladder first moves a v0.7 backup's
 *  selected scenario's tax rates to its retirement settings. */
export const DROPPED_SCENARIOS_TABLE = "retirement_scenarios";
/** Performance's stored yearly totals. Tag 0021's converter first keeps what only they hold. */
export const DROPPED_TOTALS_TABLE = "annual_performance";

/** The columns the tags' SQL drops, by table. */
const DROPPED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  account_basis: ["is_finalized", "latest_conversion_year"],
  account_performance: ["annual_return_pct", "is_finalized"],
  net_worth_annual: ["tax_deferred_total", "tax_free_total"],
  mc_presets: ["default_trials"],
  // The home tag's converter first moves the home loan's to the home (v0128-home.ts).
  mortgage_loans: [
    "property_value_purchase",
    "property_value_estimated",
    "use_purchase_or_estimated",
  ],
  // Tag 0045's converter first copies it to each Retirement Profile's FI rate.
  retirement_settings: ["withdrawal_rate"],
  property_taxes: ["loan_id"],
  // Tag 0012's converter first turns it into the amount at full retirement age.
  retirement_profile_people: ["social_security_monthly"],
};

/** Restore, after every converter has read them: an older backup loses what the tags drop. */
export function dropV0114(tables: Record<string, unknown[]>): void {
  for (const [table, columns] of Object.entries(DROPPED_COLUMNS))
    for (const row of (tables[table] ?? []).filter(isRow))
      for (const column of columns) delete row[column];
  delete tables[DROPPED_SCENARIOS_TABLE];
  delete tables[DROPPED_TOTALS_TABLE];
}
