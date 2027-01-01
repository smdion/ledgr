/**
 * A row reads the same on both dialects: the PostgreSQL runner gives a
 * date as SQLite's "YYYY-MM-DD" text and a timestamp as ISO text, never a
 * Date.
 */
import { describe, it, expect } from "vitest";
import {
  runConverterPg,
  type ConverterTables,
  type DataConverter,
} from "@/lib/db/migrate/migration-converters";

describe("the PostgreSQL runner's rows", () => {
  it("gives dates and timestamps as text", async () => {
    const seen: ConverterTables[] = [];
    const reads: DataConverter = {
      tables: ["invented"],
      runs: "afterSql",
      convert: (t) => {
        seen.push(t);
        return { updates: [], notes: [] };
      },
    };
    const client = {
      query: async (sql: string) =>
        sql.startsWith("SELECT *")
          ? {
              rows: [
                {
                  id: 1,
                  day: new Date(2026, 0, 31),
                  at: new Date(Date.UTC(2026, 0, 31, 12, 30)),
                },
              ],
              fields: [
                { name: "id", dataTypeID: 23 },
                { name: "day", dataTypeID: 1082 },
                { name: "at", dataTypeID: 1184 },
              ],
            }
          : { rows: [{ present: true }], rowCount: 1 },
    };
    await runConverterPg(client, { t: reads }, "t", "afterSql");
    expect(seen[0]!["invented"]).toEqual([
      {
        id: 1,
        day: "2026-01-31",
        at: "2026-01-31T12:30:00.000Z",
      },
    ]);
  });
});
