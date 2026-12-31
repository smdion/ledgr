/**
 * A backup at the install's own schema version goes through the whole
 * restore ladder, shared by the SQLite and PostgreSQL files: on current
 * data every step leaves each row byte-identical, and an old shape the
 * backup still carries is converted, as an older backup's is.
 *
 * Imports from the app only types and the demo slugs, which load no db
 * module (see ./backup-fence-cases).
 */
import { it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { DEMO_PROFILE_SLUGS } from "@/lib/demo/slugs";
import { admin } from "../fixtures/restore-callers";
import type { FenceDb } from "./backup-fence-cases";

const FROZEN = path.resolve("tests/fixtures/frozen-backups");
const SEEDED_ON = new Date("2026-03-07T18:00:00.000Z");

type Tables = Record<string, unknown[]>;

/** The backup and demo-seed functions, loaded once the database points at
 *  its dialect. */
export async function app() {
  const versions = await import("@/lib/db/backup/version-logic");
  const { transformFromSource } =
    await import("@/lib/db/backup/restore-source");
  const { seedDevDatabase } = await import("@/server/services/demo/dev-seed");
  /** A demo household, seeded as `pnpm seed` loads it. */
  const seed = (db: FenceDb["db"], slug: string) =>
    seedDevDatabase(db as never, slug, SEEDED_ON);
  return { ...versions, transformFromSource, seed };
}

/** Each table's rows as sorted JSON text: equal text, byte-identical rows. */
export const sortedRows = (tables: Tables) =>
  Object.fromEntries(
    Object.entries(tables).map(([t, rows]) => [
      t,
      rows.map((r) => JSON.stringify(r)).sort(),
    ]),
  );

/** The install's own backup, as a file carries it. */
export async function exported(db: FenceDb["db"]) {
  const { exportBackup } = await app();
  const backup = await exportBackup(db);
  return JSON.parse(JSON.stringify(backup)) as typeof backup;
}

/** What the Performance history converter fills from the stored totals. A demo writes those totals
 *  and no history, so its first restore fills these; a restored household's rows stay. */
const FILLED_ONCE = ["performance_history", "annual_performance_before_bridge"];

/** The ladder over the install's own backup changes no row, and importing
 *  it gives back every row as exported, the `filled` tables aside. */
async function expectLadderNoOp(
  db: FenceDb["db"],
  filled: readonly string[] = [],
) {
  const sorted = (tables: Tables) =>
    sortedRows(
      Object.fromEntries(
        Object.entries(tables).filter(([t]) => !filled.includes(t)),
      ),
    );
  const { importBackup, transformFromSource } = await app();
  const backup = await exported(db);
  const result = transformFromSource(
    structuredClone(backup.tables),
    { from: backup.schemaVersion, to: backup.schemaVersion },
    backup.sourceDialect!,
    backup.exportedAt,
  );
  expect(result.transformed).toBe(false);
  expect(sorted(result.tables)).toEqual(sorted(backup.tables));
  await importBackup(db, structuredClone(backup), admin);
  expect(sorted((await exported(db)).tables)).toEqual(sorted(backup.tables));
}

const releases = fs
  .readdirSync(FROZEN)
  .filter((f) => f.endsWith(".json.gz"))
  .map((f) => f.replace(/\.json\.gz$/, ""));

export function sameVersionRestoreCases(fresh: () => Promise<FenceDb>) {
  it("a backup at this version with a percent match that has no rate restores with its rate", async () => {
    const { db, done } = await fresh();
    try {
      const { seed, importBackup } = await app();
      await seed(db, "dual-income-family");
      const backup = await exported(db);
      const [account] = backup.tables["contribution_accounts"] as Record<
        string,
        unknown
      >[];
      Object.assign(account!, {
        employer_match_type: "percent_of_contribution",
        employer_match_value: "50",
        employer_match_rate: null,
      });

      await importBackup(db, backup, admin);
      const after = (await exported(db)).tables[
        "contribution_accounts"
      ] as Record<string, unknown>[];
      const restored = after.find((a) => a["id"] === account!["id"])!;
      expect(Number(restored["employer_match_rate"])).toBe(0.5);
      expect(restored["employer_match_value"]).toBeNull();
    } finally {
      await done();
    }
  });

  it("a backup at this version with a plaintext connection config restores it encrypted, and an encrypted one as it was", async () => {
    const { db, done } = await fresh();
    try {
      const schema = await import("@/lib/db/schema");
      const { encryptJson } = await import("@/lib/crypto");
      const { decryptStringWithKey, isEncryptedEnvelope, parseEncryptionKey } =
        await import("@/lib/crypto-envelope");
      const key = parseEncryptionKey(process.env.ENCRYPTION_KEY);
      const { importBackup } = await app();
      const plain = { accessToken: "invented-token", budgetId: "b-1" };
      const sealed = encryptJson(plain);
      await db.insert(schema.apiConnections).values([
        { service: "ynab", config: plain },
        // The column's type is the decrypted config; it stores the envelope.
        { service: "actual", config: sealed as never },
      ]);
      const backup = await exported(db);

      await importBackup(db, backup, admin);
      const rows = await db.select().from(schema.apiConnections);
      const config = (service: string) =>
        rows.find((r) => r.service === service)!.config;
      const ynab = config("ynab");
      expect(isEncryptedEnvelope(ynab)).toBe(true);
      expect(JSON.parse(decryptStringWithKey(key, ynab as never))).toEqual(
        plain,
      );
      expect(config("actual")).toEqual(sealed);
    } finally {
      await done();
    }
  });

  for (const slug of DEMO_PROFILE_SLUGS)
    it(`demo ${slug}: its backup at this version restores byte-identical through the ladder`, async () => {
      const { db, done } = await fresh();
      try {
        const { seed } = await app();
        await seed(db, slug);
        await expectLadderNoOp(db, FILLED_ONCE);
        await expectLadderNoOp(db);
      } finally {
        await done();
      }
    }, 60_000);

  it.each(releases)(
    "the %s frozen backup, once restored, restores again byte-identical through the ladder",
    async (release) => {
      const { db, done } = await fresh();
      try {
        const { importBackup } = await app();
        const gz = fs.readFileSync(path.join(FROZEN, `${release}.json.gz`));
        await importBackup(
          db,
          JSON.parse(gunzipSync(gz).toString("utf8")) as never,
          admin,
        );
        await expectLadderNoOp(db);
      } finally {
        await done();
      }
    },
    60_000,
  );
}
