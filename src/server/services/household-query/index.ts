/**
 * The chat's read-only query over the household's data: what tables there are for this person,
 * and one SELECT over fresh copies of the ones it names.
 */
import { firstSpendingDay } from "@/lib/pure/budget/category-spend";
import { olderYears, type OlderYears } from "./older-years";
import { appTransactions, SHAPED_TABLES } from "./shaped-tables";
import {
  STORED_TABLES,
  type HouseholdTable,
  type QueryCtx,
} from "./stored-tables";
import { inTurn, runInSandbox, type QueryResult } from "./sandbox";

const TABLES: readonly HouseholdTable[] = [...SHAPED_TABLES, ...STORED_TABLES];

const allowed = (ctx: QueryCtx, table: HouseholdTable) =>
  table.needs === undefined || ctx.scope.can(table.needs);

/** The days spending is known for, in words. A year before them has none on record, whatever
 *  else the app holds from it. */
async function coverage(ctx: QueryCtx, older: OlderYears) {
  const read = await appTransactions(ctx, older);
  if (read.state === "notConnected")
    return "No budget app is connected, so there are no transactions: spending is not known, not $0.";
  if (read.state === "notSynced")
    return "The budget app hasn't synced yet, so there are no transactions: spending is not known, not $0.";
  const first = firstSpendingDay(read.entries, read.placeOf);
  const known = first
    ? `Spending is known from ${first} through ${read.through}. Before and after those days it is not known, not $0, even where other entries exist.`
    : `The app has no spending from ${read.from} through ${read.through}: it is not known, not $0.`;
  return `${known} ${
    read.olderFailed === "timedOut"
      ? "The app didn't send earlier years in time: answer for the days above and say so. Don't ask for them again."
      : read.olderFailed
        ? "Earlier years couldn't be read from the app."
        : `Entries from before ${read.from} haven't been read: older_from_year reads them.`
  }`;
}

/** The tables this person may query, a line each, and what the transactions cover today. */
export async function describeHouseholdTables(ctx: QueryCtx) {
  return {
    tables: TABLES.filter((t) => allowed(ctx, t)).map(
      ({ name, columns, note }) => ({ name, columns, note }),
    ),
    coverage: await coverage(ctx, null),
  };
}

/** Queries at once that fetch older years: each holds what it fetched until its turn. */
const MAX_OLDER = 10;
let holdingOlder = 0;

const names = (sql: string, table: string) =>
  new RegExp(`\\b${table}\\b`, "i").test(sql);

/** `sql` over the tables it names, as this person may see them. */
export async function queryHousehold(
  ctx: QueryCtx,
  input: { sql: string; olderFromYear?: number },
): Promise<QueryResult & { coverage?: string }> {
  const named = TABLES.filter((t) => names(input.sql, t.name));
  const refused = named.find((t) => !allowed(ctx, t));
  if (refused)
    return {
      error: `${refused.name} needs the ${refused.needs} permission, which this person doesn't have.`,
    };
  if (!names(input.sql, "transactions") || input.olderFromYear === undefined)
    return answer(ctx, named, input.sql, null);
  if (holdingOlder >= MAX_OLDER)
    return { error: "Too many queries are reading older years. Try again." };
  holdingOlder++;
  try {
    // Before the query's turn, so a slow app holds up no query that doesn't need it.
    const older = await olderYears(ctx, input.olderFromYear);
    return await answer(ctx, named, input.sql, older);
  } finally {
    holdingOlder--;
  }
}

/** `sql` over `tables`, read and run when its turn comes. */
async function answer(
  ctx: QueryCtx,
  tables: readonly HouseholdTable[],
  sql: string,
  older: OlderYears,
): Promise<QueryResult & { coverage?: string }> {
  const result = await inTurn(async () => {
    const copies = [];
    // One read after another: a PostgreSQL client runs one query at a time.
    for (const table of tables)
      copies.push({
        name: table.name,
        columns: table.columns.map((c) => c.replace(/\?$/, "")),
        rows: await table.load(ctx, older),
      });
    return runInSandbox(copies, sql);
  });
  return names(sql, "transactions")
    ? { ...result, coverage: await coverage(ctx, older) }
    : result;
}
