import * as fs from "fs";
import * as path from "path";

/** Backups hold the household's data and stored credentials: owner-only. */
const BACKUP_FILE_MODE = 0o600;

/** Write a backup file readable by its owner only; an existing file is made owner-only before it is written. */
export function writeBackupFile(filePath: string, data: string): void {
  if (fs.existsSync(filePath)) restrictBackupFile(filePath);
  fs.writeFileSync(filePath, data, { mode: BACKUP_FILE_MODE });
}

/** Make a backup another tool wrote (SQLite's `VACUUM INTO`) owner-only. */
export function restrictBackupFile(filePath: string): void {
  fs.chmodSync(filePath, BACKUP_FILE_MODE);
}

/**
 * First directory that actually accepts a write, from an ordered candidate
 * list. The pre-upgrade backup is the safety net before a destructive
 * squash / DROP, so "the directory exists" is not enough: in a container
 * with a read-only rootfs `/app/data` can be present but not a writable
 * mount, and `writeFileSync` there throws EROFS.
 *
 *  1. `LEDGR_BACKUP_DIR` — point this at a writable volume mount in the
 *     deployment (what a read-only-rootfs container needs).
 *  2. `/app/data` — the default data directory; works when it IS a writable
 *     mount.
 *  3. `/tmp` — last resort that still beats no backup: it survives the
 *     migration run (long enough for an operator to copy the file out),
 *     just not a container restart. Usually a tmpfs even on a read-only
 *     rootfs.
 *  4. `.` — local/dev.
 *
 * Returns `null` only when every candidate rejects a probe write — a
 * genuinely unwritable environment, which the callers log.
 */
export function resolveWritableBackupDir(): string | null {
  const candidates = [
    process.env.LEDGR_BACKUP_DIR,
    "/app/data",
    "/tmp",
    ".",
  ].filter((d): d is string => !!d && d.trim().length > 0);
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, `.pre-upgrade-backup-probe-${process.pid}`);
      fs.writeFileSync(probe, "");
      fs.unlinkSync(probe);
      return dir;
    } catch {
      // not writable — try the next candidate
    }
  }
  return null;
}
