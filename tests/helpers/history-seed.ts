/** Performance's recorded history, as an upgrade leaves it: money no account's record holds, and
 *  the years already closed. */
import * as schema from "@/lib/db/schema-sqlite";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

type HistoryRow = typeof schema.performanceHistory.$inferInsert;

/** One history row, $0 where nothing is said. Its lifetime figures are what the year brought in
 *  from before it. */
export function seedHistory(
  db: BetterSQLite3Database<typeof schema>,
  row: Pick<HistoryRow, "year" | "category"> & Partial<HistoryRow>,
): number {
  return db
    .insert(schema.performanceHistory)
    .values({
      beginningBalance: "0",
      totalContributions: "0",
      yearlyGainLoss: "0",
      endingBalance: "0",
      employerContributions: "0",
      distributions: "0",
      fees: "0",
      rollovers: "0",
      lifetimeGains: "0",
      lifetimeContributions: "0",
      lifetimeMatch: "0",
      ...row,
    })
    .returning({ id: schema.performanceHistory.id })
    .get().id;
}

/** Years closed with nothing recorded about their plan or pay. */
export function seedClosedYears(
  db: BetterSQLite3Database<typeof schema>,
  ...years: number[]
): void {
  db.insert(schema.yearCloseRecords)
    .values(years.map((year) => ({ year })))
    .run();
}
