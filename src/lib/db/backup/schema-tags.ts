import { V09_LINE_TAGS } from "../migrate/squashed-lines";
import pgJournal from "../../../../drizzle/meta/_journal.json";

/** The v0.9 line's migration tags, then the journal's (both dialects share
 *  them). Position means age. */
export const TAGS_SINCE_V09: readonly string[] = [
  ...V09_LINE_TAGS,
  ...pgJournal.entries.map((e) => e.tag),
];
