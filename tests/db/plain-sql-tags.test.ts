/**
 * A tag with no converter, as the restore step sees it: a backup from before
 * it passes through as saved but for the columns the tag drops, for the
 * restore's insert to leave a new column to its default.
 */
import { describe, it, expect } from "vitest";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { BRIDGE_TAG } from "@/lib/db/migrate/bridge-line";
import pgJournal from "../../drizzle/meta/_journal.json";

const TAGS = pgJournal.entries.map((e) => e.tag);

const restored = (label: string, tables: Record<string, unknown[]>) =>
  transformBackupToCurrentSchema(tables, label, TAGS.at(-1)!).tables;

/** Invented accounts. */
const ACCOUNTS = [
  { id: 71, institution: "Example Bank", display_name: null },
  { id: 72, institution: "Example Fund", display_name: "Invented IRA" },
];

describe("the tag that drops the stored account name", () => {
  it.each([BRIDGE_TAG, "0000_v013_initial_schema"])(
    "a backup from before it (%s) loses only that column",
    (label) => {
      const tables = {
        performance_accounts: ACCOUNTS.map((a) => ({
          ...a,
          account_label: `401k (${a.institution})`,
        })),
        // The same column name on a table that keeps it.
        account_performance: [{ id: 1, account_label: "401k (Example Bank)" }],
      };
      const before = structuredClone(tables);
      expect(restored(label, tables)).toEqual({
        ...before,
        performance_accounts: ACCOUNTS,
      });
      expect(tables).toEqual(before);
    },
  );

  it("a backup from after it restores as saved", () => {
    const tables = { performance_accounts: ACCOUNTS };
    expect(restored(TAGS.at(-1)!, tables)).toEqual(tables);
  });
});
