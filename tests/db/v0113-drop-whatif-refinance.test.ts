/**
 * The what-if refinance tag (v0113-drop-whatif-refinance.ts) as the restore step runs it: an older
 * backup's what-if rows lose the refinance rate and term and keep the rest. A replay changes
 * nothing. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import { dropWhatIfRefinance } from "@/lib/db/migrate/v0113-drop-whatif-refinance";
import { DROP_PRESET_TWEAKS_TAG } from "@/lib/db/migrate/v0113-drop-preset-tweaks";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { SQL_TAG_ROW_COUNTS } from "@/lib/db/migrate/sql-row-counts";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import {
  KEPT_ROW,
  TABLE as WHATIF_TABLE,
  TAG as DROP_WHATIF_REFINANCE_TAG,
  WHATIF,
} from "./drop-whatif-refinance-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);

const older = () => ({
  [WHATIF_TABLE]: [{ ...WHATIF, loan_id: null }],
});

describe("the what-if refinance tag", () => {
  it("is the journal's tag after the preset tweaks tag in both dialects, plain SQL with no row counts", () => {
    expect(TAGS.indexOf(DROP_WHATIF_REFINANCE_TAG)).toBe(
      TAGS.indexOf(DROP_PRESET_TWEAKS_TAG) + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(DROP_WHATIF_REFINANCE_TAG)).toEqual([]);
    expect(SQL_TAG_ROW_COUNTS).not.toHaveProperty(DROP_WHATIF_REFINANCE_TAG);
  });

  it("strips the refinance columns, keeps the rest, and a second pass changes nothing", () => {
    const tables: Record<string, unknown[]> = older();
    dropWhatIfRefinance(tables);
    const once = structuredClone(tables);
    expect(tables[WHATIF_TABLE]).toEqual([KEPT_ROW]);
    dropWhatIfRefinance(tables);
    expect(tables).toEqual(once);
  });

  it("leaves a backup with no what-if table as it is", () => {
    const tables: Record<string, unknown[]> = { people: [] };
    dropWhatIfRefinance(tables);
    expect(tables).toEqual({ people: [] });
  });

  it.each([
    ["v0.11.2", "0032_v0112_part_d"],
    ["the tag before", DROP_PRESET_TWEAKS_TAG],
  ])(
    "a %s backup restores its what-if without the refinance columns",
    (_, label) => {
      const { tables } = transformBackupToCurrentSchema(
        older(),
        label,
        TAGS.at(-1)!,
      );
      expect(tables[WHATIF_TABLE]).toEqual([KEPT_ROW]);
    },
  );
});
