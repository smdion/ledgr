/**
 * The tables a plain-SQL data tag adds rows to, deletes rows from or drops, by
 * tag (DESIGN § The two databases, migrations and backups). The release gate's row-count check
 * reads them beside the converters' `rowCounts` (scripts/migration-row-counts.ts).
 */
import {
  MIGRATION_CONVERTERS,
  tagConverters,
  type DataConverter,
} from "./migration-converters";
import {
  DROP_PRESET_TWEAKS_TAG,
  DROPPED_PRESET_TABLE,
} from "./v0113-drop-preset-tweaks";
import { DROPPED_SCENARIOS_TABLE, DROPPED_TOTALS_TABLE } from "./v0114-drops";

export const SQL_TAG_ROW_COUNTS: Readonly<
  Record<string, NonNullable<DataConverter["rowCounts"]>>
> = {
  "0027_v0112_first_retirement_profile": {
    grows: ["retirement_profiles", "retirement_profile_people", "app_settings"],
  },
  "0036_v0113_first_admin_latch": { grows: ["app_settings"] },
  [DROP_PRESET_TWEAKS_TAG]: { drops: [DROPPED_PRESET_TABLE] },
  "0002_v0114_drop_retirement_scenarios": { drops: [DROPPED_SCENARIOS_TABLE] },
  "0022_v0128_drop_stored_totals": { drops: [DROPPED_TOTALS_TABLE] },
};

/** What a tag declares of its row counts: its converters' and its plain SQL's. */
export function tagRowCounts(
  tag: string,
  converters = MIGRATION_CONVERTERS,
  sqlRowCounts = SQL_TAG_ROW_COUNTS,
) {
  return [
    ...tagConverters(tag, converters).map((c) => c.rowCounts),
    sqlRowCounts[tag],
  ];
}
