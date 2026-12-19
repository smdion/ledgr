/** Each dialect's migration tags since v0.9.0, in journal form: the line the
 *  v0.11.4 squash took out of the journal, then the journal's own entries. A
 *  converter's tag keeps its place here after a squash. */
import { V09_LINE_TAGS } from "@/lib/db/migrate/squashed-lines";
import pg from "../../drizzle/meta/_journal.json";
import sqlite from "../../drizzle-sqlite/meta/_journal.json";

const withSquashed = (entries: readonly { tag: string }[]) => ({
  entries: [...V09_LINE_TAGS, ...entries.map((e) => e.tag)].map((tag) => ({
    tag,
  })),
});

export const pgJournal = withSquashed(pg.entries);
export const sqliteJournal = withSquashed(sqlite.entries);
