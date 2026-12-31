/**
 * The bridge's unread-values converter (v0128-unread-values.ts) as the restore step runs it. The
 * real migrator runs the same rows on both databases in v0114-squash-cases.ts.
 */
import { describe, it, expect } from "vitest";
import { UNREAD_VALUES_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-unread-values";
import { PORTFOLIO_BROKERAGE_ONLY_TAG } from "@/lib/db/migrate/v0126-portfolio-brokerage-only";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { pgJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import { AFTER, asText, BEFORE, shown } from "./unread-values-cases";

describe("what nothing reads inside stored rows", () => {
  it.each([
    ["values", () => structuredClone(BEFORE)],
    ["text", asText],
  ] as const)(
    "goes, what counts stays, and a replay writes nothing (JSON as %s)",
    (_, backup) => {
      const tables = expectRestoreReplaySafe(CONVERTER, backup());
      expect(shown(tables)).toEqual(AFTER);
    },
  );

  it("goes when a v0.12.7 backup is restored", () => {
    const { salary_profiles: _whole, ...backup } = structuredClone(BEFORE);
    const { tables } = transformFromSource(
      backup,
      {
        from: PORTFOLIO_BROKERAGE_ONLY_TAG,
        to: pgJournal.entries.at(-1)!.tag,
      },
      "postgres",
      "2026-12-30T12:00:00.000Z",
    );
    expect(shown(tables)).toMatchObject({
      // The restore adds the filing-status marker.
      settings: [...AFTER.settings, "tax_filing_status_upgrade"],
      planned: AFTER.planned,
      changes: AFTER.changes,
    });
  });
});
