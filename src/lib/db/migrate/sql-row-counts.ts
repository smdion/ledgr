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

export const SQL_TAG_ROW_COUNTS: Readonly<
  Record<string, NonNullable<DataConverter["rowCounts"]>>
> = {};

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
