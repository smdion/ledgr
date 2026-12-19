/**
 * The data files for a migrator test that runs the whole migrator on a cut
 * journal: the repo's tax data and other reference files, and a presets
 * file with no rows. The shipped presets fill columns a cut journal's
 * tables lack; no such test reads a preset row, and
 * tests/db/simulation-presets.test.ts covers the seed.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import {
  SIMULATION_PRESETS_FILE,
  SIMULATION_PRESETS_FORMAT_VERSION,
  SIMULATION_PRESET_TABLES,
} from "@/lib/db/migrate/reference-reconcile-core";

export function linkMigratorData(repo: string, dir: string): void {
  fs.symlinkSync(path.join(repo, "tax-data"), path.join(dir, "tax-data"));
  const presets = path.join(dir, SIMULATION_PRESETS_FILE);
  const data = path.dirname(SIMULATION_PRESETS_FILE);
  fs.mkdirSync(path.join(dir, data), { recursive: true });
  for (const name of fs.readdirSync(path.join(repo, data)))
    if (path.join(data, name) !== SIMULATION_PRESETS_FILE)
      fs.symlinkSync(path.join(repo, data, name), path.join(dir, data, name));
  fs.writeFileSync(
    presets,
    JSON.stringify({
      formatVersion: SIMULATION_PRESETS_FORMAT_VERSION,
      ...Object.fromEntries(SIMULATION_PRESET_TABLES.map((t) => [t, []])),
      built_in_mixes: [],
    }),
  );
}
