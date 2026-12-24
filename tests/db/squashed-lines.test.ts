/**
 * The migrations earlier squashes took out of the journal are frozen: an
 * install is upgraded only when it recorded exactly the v0.9 line's hashes,
 * so one wrong character locks every household out.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  SQUASHED_LINE_TIP,
  SQUASHED_PG,
  SQUASHED_SQLITE,
  V09_LINE_TAGS,
} from "@/lib/db/migrate/squashed-lines";
import v09Line from "@/lib/db/migrate/v09-line-migrations.json";
import v0101 from "../fixtures/v08-migration-hashes-v0.10.1.json";

describe("the squashed lines", () => {
  it("hold v0.11.3's 49 migration files, by tag and hash in both dialects", () => {
    // Of the files at the v0.11.3 release tag, in journal order.
    expect(v09Line).toHaveLength(49);
    expect(
      createHash("sha256").update(JSON.stringify(v09Line)).digest("hex"),
    ).toBe("a6cf8aa9ba40c14e1e7462c476dc86e63d5d02ac79f74a5bdbd0480dc9b57cb5");
  });

  it("give each dialect one hash per tag, in journal order", () => {
    for (const { line } of [SQUASHED_PG, SQUASHED_SQLITE])
      expect(Object.values(line)).toEqual(V09_LINE_TAGS);
    expect(V09_LINE_TAGS.at(-1)).toBe(SQUASHED_LINE_TIP);
  });

  it("agree with v0.10.1's hand list of PostgreSQL hashes", () => {
    const known = { ...SQUASHED_PG.older, ...SQUASHED_PG.line };
    for (const [hash, tag] of v0101)
      expect([hash, known[hash!]]).toEqual([hash, tag]);
  });
});
