/**
 * The what-if refinance tag (v0113-drop-whatif-refinance.ts) as the restore step runs it: an older
 * backup's what-if rows lose the refinance rate and term and keep the rest. A replay changes
 * nothing. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import { dropWhatIfRefinance } from "@/lib/db/migrate/v0113-drop-whatif-refinance";
import { DROP_PRESET_TWEAKS_TAG } from "@/lib/db/migrate/v0113-drop-preset-tweaks";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { pgJournal } from "../helpers/release-journals";
import {
  KEPT_ROW,
  TABLE as WHATIF_TABLE,
  WHATIF,
} from "./drop-whatif-refinance-cases";

const TAGS = pgJournal.entries.map((e) => e.tag);

const older = () => ({
  [WHATIF_TABLE]: [{ ...WHATIF, loan_id: null }],
});

describe("the what-if refinance tag", () => {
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
