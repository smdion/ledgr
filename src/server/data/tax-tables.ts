/** The stored tax tables, every year's rows: the readers pick the year (resolveTaxParams). */
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";

/** Every year's contribution and IRS limits. */
export function listContributionLimits(db: DbOrTx) {
  return db.select().from(schema.contributionLimits);
}

/** The rows a paycheck is priced on, as resolvePaycheckTaxParams takes them: limits and
 *  withholding. A paycheck reads no capital gains, IRMAA or poverty-line table. */
export async function loadPaycheckTaxRows(db: DbOrTx) {
  const [vintage, contributionLimits, withholdingBrackets] = await Promise.all([
    db.select().from(schema.taxParams),
    listContributionLimits(db),
    db.select().from(schema.taxBrackets),
  ]);
  return {
    vintage,
    contributionLimits,
    withholdingBrackets,
    ltcgBrackets: [],
    irmaaBrackets: [],
    fpl: [],
  };
}
