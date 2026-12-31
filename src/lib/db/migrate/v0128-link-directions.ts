/** Budget-app links on anything but an investment account only ever read the budget app. One saved
 *  as "both" says so now, and one saved as "push", which sent nothing, goes: as a "pull" it would
 *  write over Ledgr's own value at the next sync. */
// No import from migration-converters.ts, which registers this one.
import {
  isEmpty,
  isRow,
  jsonArray,
  type Row,
  type Update,
} from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const CONNECTIONS = "api_connections";
const MAPPINGS = "account_mappings";

/** An investment account's link, which does send. The one it reads by is the household's choice:
 *  Settings shows it, and it stays as saved. */
const isInvestment = (link: Row) =>
  !isEmpty(link["performanceAccountId"]) ||
  String(link["localId"] ?? "").startsWith("performance:");

export const LINK_DIRECTIONS_CONVERTER = {
  tables: [CONNECTIONS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates: Update[] = [];
    const count = { both: 0, push: 0 };
    for (const connection of rowsOf(tables, CONNECTIONS)) {
      const links = jsonArray(connection[MAPPINGS]);
      if (!links) continue;
      const next = links.flatMap((link) => {
        if (!isRow(link) || isInvestment(link)) return [link];
        const direction = link["syncDirection"];
        if (direction !== "both" && direction !== "push") return [link];
        count[direction]++;
        return direction === "both" ? [{ ...link, syncDirection: "pull" }] : [];
      });
      if (next.length !== links.length || next.some((l, i) => l !== links[i]))
        updates.push({
          table: CONNECTIONS,
          id: Number(connection["id"]),
          set: { [MAPPINGS]: next },
        });
    }
    return {
      updates,
      notes: [
        `${count.both} budget-app links that only read saved as reading, ${count.push} that sent nothing removed`,
      ],
    };
  },
} as const;
