/** A retirement settings row as a writer inserts it: where IRMAA is paid is
 *  stated, never left to the column's default. */
import type * as schema from "@/lib/db/schema";

/** The insert type with the IRMAA choice required. */
export type RetirementSettingsInsert =
  typeof schema.retirementSettings.$inferInsert & {
    irmaaOnTopOfBudget: boolean;
  };

/** A new household pays IRMAA on top of its Retirement budget; a stored row
 *  keeps its own choice (the column's default is the older "inside"). */
export const DEFAULT_IRMAA_ON_TOP_OF_BUDGET = true;

/** The demo's new household row: filing status "Auto" (null, this year's
 *  status), and the IRMAA choice a new household starts with. */
export const NEW_HOUSEHOLD_ROW = {
  filingStatus: null,
  irmaaOnTopOfBudget: DEFAULT_IRMAA_ON_TOP_OF_BUDGET,
} as const;
