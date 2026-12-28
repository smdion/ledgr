/** What the tags after the squashed baseline drop, on restore: their SQL drops it, not a
 *  converter, so a restore strips it from an older backup. */
import { isRow } from "./converter-rows";

/** The table the tags' SQL drops. The restore ladder first moves a v0.7 backup's
 *  selected scenario's tax rates to its retirement settings. */
export const DROPPED_SCENARIOS_TABLE = "retirement_scenarios";

/** The columns the tags' SQL drops, by table. */
const DROPPED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  annual_performance: ["is_immutable"],
  mc_presets: ["default_trials"],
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
}
