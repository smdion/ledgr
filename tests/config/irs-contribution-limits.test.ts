/**
 * The shipped limits (`tax-data/us-federal/<year>.json` `limits`) against
 * the figures as published: every key, every shipped year. Each figure is
 * hand-keyed and cited in `tests/fixtures/irs-published/<year>.ts`
 * (`limits`), from the notice, revenue procedure, publication or statute
 * that prints it. The standard deduction and § 63(f) keys are checked
 * cell by cell in `tests/tax-data/irs-published.test.ts`.
 *
 * A shipped key with no published figure fails, so a new key or a new
 * year is always pinned. A published figure for a key Ledgr doesn't ship
 * fails too, so a renamed key can't leave its pin behind.
 */
import { describe, expect, it } from "vitest";
import { taxDataLimitMap } from "../helpers/tax-data";
import { PUBLISHED } from "../fixtures/irs-published";
import { TABLE_LIMIT_KEYS } from "../fixtures/irs-published/types";

/** contribution_limits from the tax-data file, `"year:limit_type" → value`. */
const seedLimits = taxDataLimitMap();

/** The shipped limit keys of each year. */
const shippedKeys = new Map<string, Set<string>>();
for (const key of seedLimits.keys()) {
  const [year, type] = key.split(":");
  const set = shippedKeys.get(year!) ?? new Set<string>();
  set.add(type!);
  shippedKeys.set(year!, set);
}

/** Answer-key case ids (`<area>/<id> [ROW]`) a pin carries in its title. */
const CASES: readonly { key: string; id: string }[] = [
  { key: "2025:401k_total_additions_limit", id: "limits/415c-2025 [LIM-02]" },
  { key: "2026:401k_total_additions_limit", id: "limits/415c-2026 [LIM-02]" },
  { key: "2027:401k_total_additions_limit", id: "limits/415c-2027 [LIM-02]" },
];
const CASE_IDS = new Map(CASES.map((c) => [c.key, c.id]));

describe("seed key completeness", () => {
  // Reads of newer keys are soft (a missing key hides a feature rather than
  // throwing), so a year seeded without one would fail silently once it
  // became the newest year. Every year must carry the previous year's keys.
  it("every tax year has every limit type the previous year had", () => {
    const years = [...shippedKeys.keys()].sort();
    for (let i = 1; i < years.length; i++) {
      const missing = [...shippedKeys.get(years[i - 1]!)!].filter(
        (t) => !shippedKeys.get(years[i]!)!.has(t),
      );
      expect(missing, `${years[i]} is missing`).toEqual([]);
    }
  });
});

describe("published limits: coverage", () => {
  it.each([...shippedKeys.keys()])(
    "%s: every shipped limit key has a published figure, and no published figure lacks a shipped key",
    (year) => {
      const published = PUBLISHED[year]?.limits ?? {};
      const shipped = [...shippedKeys.get(year)!]
        .filter((k) => !TABLE_LIMIT_KEYS.includes(k))
        .sort();
      expect(
        shipped.filter((k) => !published[k]),
        `${year}: shipped with no published figure in tests/fixtures/irs-published/${year}.ts`,
      ).toEqual([]);
      expect(
        Object.keys(published).filter((k) => !shipped.includes(k)),
        `${year}: published figure for a key Ledgr doesn't ship`,
      ).toEqual([]);
    },
  );

  it("every answer-key case names a shipped, published key", () => {
    for (const { key } of CASES) {
      const [year, type] = key.split(":");
      expect(seedLimits.has(key), key).toBe(true);
      expect(PUBLISHED[year!]?.limits[type!], key).toBeDefined();
    }
  });

  it("every table-checked key is shipped in every year", () => {
    for (const [year, keys] of shippedKeys)
      expect(
        TABLE_LIMIT_KEYS.filter((k) => !keys.has(k)),
        `${year} lacks a key tests/tax-data/irs-published.test.ts checks`,
      ).toEqual([]);
  });
});

for (const [year, keys] of shippedKeys) {
  describe(`${year} shipped limits against the publications`, () => {
    const published = PUBLISHED[year]?.limits ?? {};
    for (const limitType of [...keys].filter((k) => published[k])) {
      const { value, cite } = published[limitType]!;
      const id = CASE_IDS.get(`${year}:${limitType}`);
      const title = `${limitType} = ${value.toLocaleString("en-US")} (${cite})`;
      it(id ? `${id} ${title}` : title, () => {
        expect(seedLimits.get(`${year}:${limitType}`)).toBe(value);
      });
    }
  });
}
