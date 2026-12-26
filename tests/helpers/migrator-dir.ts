/**
 * A temp folder that a test runs the whole SQLite migrator in: a copy of
 * the repo's migrations, the data files it reads, the database and backup
 * paths in the environment, and the working directory. `close()` puts the
 * working directory and the environment back and deletes the folder.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { linkMigratorData } from "../db/migrator-data";

export type MigratorDir = { dir: string; close: () => void };

/**
 * `presets`: "shipped" links the repo's tax and reference data as they are;
 * "empty" writes a presets file with no rows (linkMigratorData). `prepare`
 * changes the copied migrations folder before the data is linked.
 */
export function openMigratorDir(
  prefix: string,
  presets: "shipped" | "empty",
  prepare?: (migrations: string) => void,
): MigratorDir {
  const repo = process.cwd();
  const env = { ...process.env };
  const dir = fs.mkdtempSync(path.join(tmpdir(), prefix));
  const migrations = path.join(dir, "drizzle-sqlite");
  fs.cpSync(path.join(repo, "drizzle-sqlite"), migrations, {
    recursive: true,
  });
  prepare?.(migrations);
  if (presets === "empty") linkMigratorData(repo, dir);
  else
    for (const data of ["tax-data", "reference-data"])
      fs.symlinkSync(path.join(repo, data), path.join(dir, data));
  process.env.SQLITE_PATH = path.join(dir, "ledgr.db");
  process.env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
  delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
  process.chdir(dir);
  return {
    dir,
    close: () => {
      process.chdir(repo);
      process.env = { ...env };
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
