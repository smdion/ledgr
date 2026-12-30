/** A retirement settings row as a writer inserts it: where IRMAA is paid is
 *  stated, never left to the column's default. */
import type * as schema from "@/lib/db/schema";

/** What a new row holds in the columns of removed settings, which nothing reads
 *  and the bridge drops. Tag 0022's converter fills an empty overlay, so a row
 *  left empty wouldn't come back from a backup as it was. */
export const REMOVED_SETTINGS = { rothBracketOverlay: false } as const;

/** The insert type with the IRMAA choice and the removed settings required. */
export type RetirementSettingsInsert =
  typeof schema.retirementSettings.$inferInsert & {
    irmaaOnTopOfBudget: boolean;
  } & typeof REMOVED_SETTINGS;

/** A new household pays IRMAA on top of its Retirement budget; a stored row
 *  keeps its own choice (the column's default is the older "inside"). */
export const DEFAULT_IRMAA_ON_TOP_OF_BUDGET = true;

/** The demo's new household row: filing status "Auto" (null, this year's
 *  status), and the IRMAA choice a new household starts with. */
export const NEW_HOUSEHOLD_ROW = {
  ...REMOVED_SETTINGS,
  filingStatus: null,
  irmaaOnTopOfBudget: DEFAULT_IRMAA_ON_TOP_OF_BUDGET,
} as const;
