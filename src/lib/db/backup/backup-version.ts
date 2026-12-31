/** Which backups and saved versions this Ledgr opens: the bridge's and every later one up to
 *  its own. Nothing here can convert an older one. */
import pgJournal from "../../../../drizzle/meta/_journal.json";
import { BRIDGE_TAG } from "../migrate/bridge-line";

const TAGS = pgJournal.entries.map((e) => e.tag);

/** The labels it opens: the bridge's last migration, then each of this journal's after it. */
const OPENED: ReadonlySet<string> = new Set([
  BRIDGE_TAG,
  ...TAGS.slice(TAGS.indexOf(BRIDGE_TAG) + 1),
]);

/** Whether a backup labelled `label` can be read. The install's own label always can,
 *  whatever it reads as. */
export function opensBackup(label: string, currentVersion: string): boolean {
  return label === currentVersion || OPENED.has(label);
}

/** A backup names a migration, not a Ledgr version, so one message covers too old and too new. */
export const BACKUP_NOT_OPENED =
  "This Ledgr can't open this backup. It opens only backups made by v0.12.8 or a later version, up to its own. If the backup is older: start v0.12.8 on an empty database, import the backup there, then upgrade that database to this version. If v0.12.8 can't open it either, a newer Ledgr made it: import it with that version. Nothing has been changed.";

/** The bridge writes each saved version's original to the backup folder before converting it,
 *  under this name; one still in the older form couldn't be converted. */
export const savedVersionNotOpened = (id: number) =>
  `This saved version is in an older form that this Ledgr can't open. When v0.12.8 started, it put the original in the backup folder, as a file that begins with "saved-version-${id}-". Import that file with v0.12.8 on an empty database. Nothing has been changed.`;
