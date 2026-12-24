/**
 * Pre-migration backup rules in db-migrate.ts: which migrations are pending
 * (and so what the backup is labelled as), and that a missing backup stops
 * the migration unless explicitly skipped.
 */
import { describe, it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import * as crypto from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import {
  BackupRequiredError,
  pendingJournalEntries,
  preUpgradeBackupTables,
  prunePreUpgradeBackups,
  requireBackupOrAbort,
} from "../../db-migrate";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";

const journal = JSON.parse(
  readFileSync(path.join(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string }[] };
const hashOf = (tag: string) =>
  createHash("sha256")
    .update(
      readFileSync(path.join(process.cwd(), "drizzle", `${tag}.sql`), "utf8"),
    )
    .digest("hex");

describe("pendingJournalEntries", () => {
  it("lists migrations not yet recorded and labels the backup with the last recorded one", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "ledgr-pending-"));
    const tags = ["0000_a", "0001_b", "0002_c"];
    for (const tag of tags) writeFileSync(path.join(folder, `${tag}.sql`), tag);
    const recorded = new Set([
      createHash("sha256").update("0000_a").digest("hex"),
    ]);
    expect(
      pendingJournalEntries(
        { entries: tags.map((tag) => ({ tag })) },
        folder,
        recorded,
        crypto,
      ),
    ).toEqual({ pendingTags: ["0001_b", "0002_c"], lastAppliedTag: "0000_a" });
    rmSync(folder, { recursive: true });
  });

  it("has nothing pending when every migration is recorded", () => {
    const recorded = new Set(journal.entries.map((e) => hashOf(e.tag)));
    expect(
      pendingJournalEntries(journal, "./drizzle", recorded, crypto).pendingTags,
    ).toEqual([]);
  });
});

describe("requireBackupOrAbort", () => {
  afterEach(() => {
    delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
  });

  it("refuses to migrate without a backup", () => {
    expect(() => requireBackupOrAbort(null)).toThrow(BackupRequiredError);
    expect(() => requireBackupOrAbort(null)).toThrow(/Refusing to migrate/);
  });

  it("proceeds when a backup was written", () => {
    expect(() =>
      requireBackupOrAbort("/data/pre-upgrade-backup.json"),
    ).not.toThrow();
  });

  it("proceeds without a backup only when explicitly told to", () => {
    process.env.LEDGR_SKIP_PREMIGRATION_BACKUP = "true";
    expect(() => requireBackupOrAbort(null)).not.toThrow();
  });
});

describe("prunePreUpgradeBackups", () => {
  it("keeps the newest five backups and leaves other files alone", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ledgr-prune-"));
    try {
      for (let i = 1; i <= 7; i++)
        writeFileSync(
          path.join(dir, `pre-upgrade-backup-2026-10-0${i}T00-00-00-000Z.json`),
          "{}",
        );
      writeFileSync(path.join(dir, "ledgr.db"), "");
      writeFileSync(path.join(dir, "my-notes.json"), "{}");
      prunePreUpgradeBackups(dir);
      expect(readdirSync(dir).sort()).toEqual([
        "ledgr.db",
        "my-notes.json",
        "pre-upgrade-backup-2026-10-03T00-00-00-000Z.json",
        "pre-upgrade-backup-2026-10-04T00-00-00-000Z.json",
        "pre-upgrade-backup-2026-10-05T00-00-00-000Z.json",
        "pre-upgrade-backup-2026-10-06T00-00-00-000Z.json",
        "pre-upgrade-backup-2026-10-07T00-00-00-000Z.json",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("preUpgradeBackupTables (PostgreSQL's pre-upgrade backup)", () => {
  it("holds every versioned table, and a table a tag drops while the database still has it", () => {
    // Containment, not order: a later tag that declares a drop changes the list.
    expect(preUpgradeBackupTables(new Set())).toEqual(
      expect.arrayContaining([...VERSION_TABLE_NAMES]),
    );
    // One drop a converter declares, one a plain-SQL tag declares.
    const withDropped = preUpgradeBackupTables(
      new Set(["retirement_budget_overrides", "mc_preset_return_overrides"]),
    );
    expect(withDropped).toEqual(
      expect.arrayContaining([...VERSION_TABLE_NAMES]),
    );
    expect(withDropped).toContain("retirement_budget_overrides");
    expect(withDropped).toContain("mc_preset_return_overrides");
  });
});
