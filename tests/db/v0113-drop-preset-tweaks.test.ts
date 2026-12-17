/**
 * The preset tweaks tag (v0113-drop-preset-tweaks.ts) as the restore step runs it: an older
 * backup's preset rows lose the dropped columns and keep the rest, its glide paths stay, and
 * its return overrides are left out. A replay changes nothing. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import {
  DROP_PRESET_TWEAKS_TAG,
  DROPPED_PRESET_TABLE,
  dropPresetTweaks,
} from "@/lib/db/migrate/v0113-drop-preset-tweaks";
import { ASSET_CLASS_SOURCE_TAG } from "@/lib/db/migrate/v0113-asset-class-source";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { SQL_TAG_ROW_COUNTS } from "@/lib/db/migrate/sql-row-counts";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";

const TAGS = pgJournal.entries.map((e) => e.tag);

/** What a preset row keeps. */
const KEPT = {
  id: 2,
  key: "default",
  label: "Example label",
  default_trials: 1000,
  sort_order: 2,
  is_active: true,
};

/** A preset row as an older backup holds it, with every dropped column set. */
const OLD_PRESET = {
  ...KEPT,
  description: "Example description",
  return_multiplier: "0.500000",
  vol_multiplier: "1.500000",
  inflation_mean: "0.040000",
  inflation_std_dev: "0.020000",
  return_clamp_min: "-0.300000",
  return_clamp_max: "0.600000",
};

const CLASS = { id: 1, name: "Example Stocks", mean_return: "0.07" };
const MIX = { id: 5, preset_id: 2, age: 60, asset_class_id: 1, allocation: 1 };
const OVERRIDE = { id: 9, preset_id: 2, asset_class_id: 1, mean_return: 0.05 };

const older = () => ({
  asset_class_params: [{ ...CLASS }],
  mc_presets: [{ ...OLD_PRESET }],
  mc_preset_glide_paths: [{ ...MIX }],
  [DROPPED_PRESET_TABLE]: [{ ...OVERRIDE }],
});

describe("the preset tweaks tag", () => {
  it("is the journal's tag after the asset-class source tag in both dialects, plain SQL declaring its drop", () => {
    expect(TAGS.indexOf(DROP_PRESET_TWEAKS_TAG)).toBe(
      TAGS.indexOf(ASSET_CLASS_SOURCE_TAG) + 1,
    );
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(DROP_PRESET_TWEAKS_TAG)).toEqual([]);
    expect(SQL_TAG_ROW_COUNTS[DROP_PRESET_TWEAKS_TAG]).toEqual({
      drops: [DROPPED_PRESET_TABLE],
    });
  });

  it("no backup table list holds the dropped table", () => {
    expect(VERSION_TABLE_NAMES).not.toContain(DROPPED_PRESET_TABLE);
  });

  it("strips the dropped columns and table, keeps the rest, and a second pass changes nothing", () => {
    const tables: Record<string, unknown[]> = older();
    dropPresetTweaks(tables);
    const once = structuredClone(tables);
    expect(tables["mc_presets"]).toEqual([KEPT]);
    expect(tables["mc_preset_glide_paths"]).toEqual([MIX]);
    expect(tables).not.toHaveProperty(DROPPED_PRESET_TABLE);
    dropPresetTweaks(tables);
    expect(tables).toEqual(once);
  });

  it("leaves a backup with no preset tables as it is", () => {
    const tables: Record<string, unknown[]> = { people: [] };
    dropPresetTweaks(tables);
    expect(tables).toEqual({ people: [] });
  });

  it.each([
    ["v0.11.2", "0032_v0112_part_d"],
    ["the tag before", ASSET_CLASS_SOURCE_TAG],
  ])(
    "a %s backup restores its preset row and glide path without the tweaks",
    (_, label) => {
      const { tables } = transformBackupToCurrentSchema(
        older(),
        label,
        TAGS.at(-1)!,
      );
      expect(tables["mc_presets"]).toEqual([KEPT]);
      expect(tables["mc_preset_glide_paths"]).toEqual([MIX]);
      expect(tables).not.toHaveProperty(DROPPED_PRESET_TABLE);
    },
  );
});
