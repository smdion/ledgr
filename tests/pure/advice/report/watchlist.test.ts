/* eslint-disable no-restricted-syntax -- as unknown as casts required to build minimal EngineDecumulationYear fixtures without satisfying every unrelated field of the full engine type */
import { describe, it, expect } from "vitest";
import { buildWatchlist } from "@/lib/pure/advice/report/watchlist";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types/index";
import { calculateProjection } from "@/lib/pure/engine";
import { cents } from "../../../fixtures/answer-key";
import { engineHousehold } from "../../../fixtures/answer-key-household";

const noopDeflate = (v: number) => v;

function decumYear(
  overrides: Partial<EngineDecumulationYear> = {},
): EngineDecumulationYear {
  return {
    year: 2040,
    age: 65,
    phase: "decumulation",
    rmdShortfallAmount: 0,
    irmaaCost: 0,
    ...overrides,
  } as unknown as EngineDecumulationYear;
}

describe("buildWatchlist", () => {
  // IRMAA is always computed for anyone 65+, so `irmaaCost: 0` means none
  // is owed and the all-clear is true (answer-key ret/A31:irmaa, below).
  it("reports a clean plan with no items when nothing is flagged", () => {
    const w = buildWatchlist([decumYear()], noopDeflate);
    expect(w.items).toHaveLength(0);
    expect(w.narrative).toMatch(/no medicare surcharges \(IRMAA\)/i);
  });

  it("flags an RMD shortfall as a warning (real 25% excise tax exposure)", () => {
    const w = buildWatchlist(
      [decumYear({ rmdShortfallAmount: 5000 })],
      noopDeflate,
    );
    expect(w.items).toHaveLength(1);
    expect(w.items[0]!.startYear).toBe(2040);
    expect(w.items[0]!.endYear).toBe(2040);
    expect(w.items[0]!.severity).toBe("warning");
    expect(w.items[0]!.detail).toMatch(/excise tax/i);
    expect(w.items[0]!.detail).toMatch(/\$5,000/);
  });

  it("flags a nonzero IRMAA surcharge as informational", () => {
    const w = buildWatchlist([decumYear({ irmaaCost: 1200 })], noopDeflate);
    expect(w.items).toHaveLength(1);
    expect(w.items[0]!.severity).toBe("info");
    expect(w.items[0]!.detail).toMatch(/Medicare surcharge/);
  });

  // $5,400 in 2046, deflated 20 years at 3%, is about $2,990 of today's.
  it("states a single year's amount in today's dollars", () => {
    const realDeflate = (v: number, year: number) =>
      v / Math.pow(1.03, year - 2026);
    const w = buildWatchlist(
      [decumYear({ year: 2046, irmaaCost: 5400 })],
      realDeflate,
    );
    expect(w.items[0]!.detail).toMatch(/\$2,9\d\d/);
    expect(w.items[0]!.detail).not.toMatch(/\$5,400/);
  });

  it("aggregates distinct concerns across years into one summary narrative", () => {
    const w = buildWatchlist(
      [
        decumYear({ year: 2040, rmdShortfallAmount: 1000 }),
        decumYear({ year: 2041, irmaaCost: 500 }),
      ],
      noopDeflate,
    );
    expect(w.items).toHaveLength(2);
    expect(w.narrative).toMatch(/required withdrawal \(RMD\) shortfall/);
    expect(w.narrative).toMatch(/Medicare surcharge \(IRMAA\)/);
  });

  it("collapses a long run of consecutive same-condition years into one ranged entry, not one line per year", () => {
    const years = Array.from({ length: 40 }, (_, i) =>
      decumYear({ year: 2044 + i, irmaaCost: 500 }),
    );
    const w = buildWatchlist(years, noopDeflate);
    expect(w.items).toHaveLength(1);
    expect(w.items[0]).toMatchObject({ startYear: 2044, endYear: 2083 });
    expect(w.items[0]!.detail).toMatch(/40 years/);
    // Amounts vary within a range, so it must not state a single one.
    expect(w.items[0]!.detail).not.toMatch(/\$/);
  });

  it("does not merge a broken run — a gap year restarts the range", () => {
    const years = [
      decumYear({ year: 2044, irmaaCost: 500 }),
      decumYear({ year: 2045, irmaaCost: 500 }),
      decumYear({ year: 2046 }), // gap
      decumYear({ year: 2047, irmaaCost: 500 }),
    ];
    const w = buildWatchlist(years, noopDeflate);
    expect(w.items).toHaveLength(2);
    expect(w.items[0]).toMatchObject({ startYear: 2044, endYear: 2045 });
    expect(w.items[1]).toMatchObject({ startYear: 2047, endYear: 2047 });
  });

  it("groups two different concurrent kinds independently, each into its own range", () => {
    const years = [
      decumYear({ year: 2044, rmdShortfallAmount: 1000, irmaaCost: 500 }),
      decumYear({ year: 2045, rmdShortfallAmount: 1200, irmaaCost: 500 }),
    ];
    const w = buildWatchlist(years, noopDeflate);
    expect(w.items).toHaveLength(2);
    const details = w.items.map((i) => i.detail);
    expect(details.some((d) => /^Required withdrawal/.test(d))).toBe(true);
    expect(details.some((d) => /^Medicare surcharge/.test(d))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Answer key: the report for a Medicare couple with the defaults
// (the private answer key, § Retirement rules, A31; verdict § 3; spec
// § 14.9 A31, adjusted for decision E1)
// ---------------------------------------------------------------------------

describe("answer key: a Medicare couple's report, awareness off", () => {
  // Invented: Ann born 1948 (78 in 2026) and Bo born 1951 (75), MFJ,
  // retired, spending 200,000 a year from Ann's 3,000,000 Traditional IRA,
  // no Social Security, 2026-2028, IRMAA awareness off (the default). Each
  // year's MAGI is the IRA draw, about 231,000 (the spending plus about
  // 31,000 of federal tax at 22% on the margin, after 32,200 + 2 × 1,650 of
  // standard deduction and what's left of the senior deduction): anywhere
  // from 218,001 to 274,000 is the first joint IRMAA tier (CMS 2026),
  // 1,148.40 each, 2,296.80 for the two.
  const report = () => {
    const years = calculateProjection(
      engineHousehold({
        status: "MFJ",
        people: [{ birthYear: 1948 }, { birthYear: 1951 }],
        traditionalIra: 3_000_000,
        spending: 200_000,
        endYear: 2029,
      }),
    ).projectionByYear.filter(
      (y): y is EngineDecumulationYear => y.phase === "decumulation",
    );
    return buildWatchlist(years, noopDeflate);
  };

  it("ret/A31:irmaa [RET-14] awareness off: the report states the surcharge, no all-clear", () => {
    // Decision E1 (IRMAA always computed): the report states the computed
    // surcharge, 2,296.80 a year for the two, so it has an IRMAA item and
    // no all-clear ("No Medicare surcharges (IRMAA) ... were found"). The
    // source's "doesn't say no IRMAA was found" becomes this (key, sources
    // that disagreed #11).
    const { items, narrative } = report();
    cents(
      {
        irmaaItems: items.filter((i) => /Medicare surcharge/.test(i.detail))
          .length,
        allClear: /no medicare surcharge/i.test(narrative) ? 1 : 0,
      },
      { irmaaItems: 1, allClear: 0 },
    );
  });
});
