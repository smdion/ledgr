/**
 * What a start does with a database, by the migrations it recorded
 * (installState), over an invented journal of two migrations and an invented
 * bridge of three. Each refusal's words are the ones the household reads in
 * the log, whole. The real migrator is held to the same table on both
 * databases in bridge-upgrade-cases.ts.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { afterAll, describe, expect, it } from "vitest";
import { installState, UpgradePathError } from "../../db-migrate";

const NOT_THROUGH_BRIDGE =
  "This database hasn't been through Ledgr v0.12.8. This version opens only data that v0.12.8 or a later v0.12 has converted. Start v0.12.8 once on this database, then start this version again. If v0.12.8 asks for an earlier version, start that one first. If a newer Ledgr last used this database, start that version instead, or restore your last backup. Nothing has been changed.";
const FROM_NEWER =
  "This database was upgraded by a newer Ledgr. Start that version again. To go back to this one, restore the backup made before the upgrade. Nothing has been changed.";
const MIXED =
  "This database's record mixes two versions of Ledgr. That happens when a backup is restored over a database that wasn't empty. Restore the backup into an empty database. Nothing has been changed.";
const incomplete = (names: string) =>
  `This database is missing something every Ledgr v0.12.8 database has: ${names}. Restore a backup made before it went missing. Nothing has been changed.`;

const folder = fs.mkdtempSync(path.join(tmpdir(), "ledgr-install-state-"));
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

const TAGS = ["0000_baseline", "0001_next"];
fs.mkdirSync(path.join(folder, "meta"));
for (const tag of TAGS) fs.writeFileSync(path.join(folder, `${tag}.sql`), tag);
fs.writeFileSync(
  path.join(folder, "meta", "0000_snapshot.json"),
  JSON.stringify({
    tables: {
      people: {
        name: "people",
        columns: { id: { name: "id" }, name: { name: "name" } },
      },
      jobs: { name: "jobs", columns: { id: { name: "id" } } },
    },
  }),
);
const journal = {
  entries: TAGS.map((tag, idx) => ({ idx, tag, when: idx })),
};
const [first, second] = TAGS.map((tag) =>
  crypto.createHash("sha256").update(tag).digest("hex"),
) as [string, string];
const BRIDGE = ["bridge-a", "bridge-b", "bridge-mark"];

const COMPLETE = { people: ["id", "name"], jobs: ["id"] };
const state = (
  recorded: readonly string[],
  tables: Record<string, string[]> = COMPLETE,
) =>
  installState(
    journal,
    folder,
    new Set(recorded),
    new Map(Object.entries(tables).map(([t, c]) => [t, new Set(c)])),
    crypto,
    new Set(BRIDGE),
  );
const refusal = (...args: Parameters<typeof state>) => {
  try {
    return `opened: ${state(...args)}`;
  } catch (err) {
    if (!(err instanceof UpgradePathError)) throw err;
    return err.message;
  }
};

describe("installState", () => {
  it("a database with no household tables is new, whatever its record says", () => {
    expect(state([], {})).toBe("fresh");
    expect(state(["unknown"], {})).toBe("fresh");
  });

  it("one that recorded this journal's migrations, all or the first, is current", () => {
    expect(state([first, second])).toBe("current");
    expect(state([first])).toBe("current");
  });

  it("one that recorded every bridge migration comes from the bridge", () => {
    expect(state(BRIDGE)).toBe("bridge");
  });

  it.each([
    ["the bridge's record short of its last", BRIDGE.slice(0, -1)],
    ["the bridge's record with a gap", [BRIDGE[0]!, BRIDGE[2]!]],
    [
      "the bridge's record with an edited migration",
      ["edited", ...BRIDGE.slice(1)],
    ],
    ["the bridge's record and one it doesn't know", [...BRIDGE, "unknown"]],
    ["a record of nothing it knows", ["unknown"]],
    ["a lost record", []],
    [
      "part of this journal's record and one it doesn't know",
      [first, "unknown"],
    ],
  ])("refuses %s: not through the bridge", (_, recorded) => {
    expect(refusal(recorded)).toBe(NOT_THROUGH_BRIDGE);
  });

  it("refuses its whole journal and one it doesn't know: a newer Ledgr", () => {
    expect(refusal([first, second, "unknown"])).toBe(FROM_NEWER);
  });

  it("refuses a record that holds this journal's and the bridge's", () => {
    expect(refusal([...BRIDGE, first, second])).toBe(MIXED);
    expect(refusal([BRIDGE[0]!, first])).toBe(MIXED);
  });

  it("refuses the bridge's record without a table or a column, by name", () => {
    expect(refusal(BRIDGE, { people: ["id"] })).toBe(
      incomplete("people.name, jobs"),
    );
  });
});
