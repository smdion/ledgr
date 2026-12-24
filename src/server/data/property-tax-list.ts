/** The property tax years the House page lists. */
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { calendarYear } from "@/lib/utils/date";
import { toNumber } from "@/lib/utils/numbers";
import { withHistoryYears } from "@/lib/pure/net-worth/property-tax-list";

/** The stored years, and year-end history's figure (no id) for each year
 *  without one, newest first. */
export async function getPropertyTaxList(db: Db) {
  const rows = await db.select().from(schema.propertyTaxes);
  const stored = rows.map((r) => ({
    ...r,
    assessedValue: r.assessedValue ? toNumber(r.assessedValue) : null,
    taxAmount: toNumber(r.taxAmount),
  }));
  const annualRows = await db
    .select({
      yearEndDate: schema.netWorthAnnual.yearEndDate,
      propertyTaxes: schema.netWorthAnnual.propertyTaxes,
    })
    .from(schema.netWorthAnnual);
  const history = annualRows
    .filter((r) => r.propertyTaxes != null)
    .map((r) => ({
      id: null,
      year: calendarYear(r.yearEndDate),
      assessedValue: null,
      taxAmount: toNumber(r.propertyTaxes!),
      note: "From historical records",
    }));
  return withHistoryYears(stored, history);
}
