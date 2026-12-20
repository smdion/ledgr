import * as schema from "@/lib/db/schema";
import { calendarYear } from "@/lib/utils/date";
import type { DbOrTx } from "@/lib/db";

/** The net_worth_annual row whose year-end date falls in `year`; undefined with none. */
export async function getNetWorthRowOfYear(db: DbOrTx, year: number) {
  const rows = await db.select().from(schema.netWorthAnnual);
  return rows.find((r) => calendarYear(r.yearEndDate) === year);
}
